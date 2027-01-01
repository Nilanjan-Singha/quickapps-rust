import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ShortcutItem, AppSettings, ShortcutCategory, LaunchResult } from './types';
import { INITIAL_SHORTCUTS, DEFAULT_SETTINGS } from './data/defaultShortcuts';
import { XedSidebar } from './components/EdgeDropSidebar';
import { AddEditModal } from './components/AddEditModal';
import { ElectronGuideModal } from './components/ElectronGuideModal';
import { DesktopSimulator } from './components/DesktopSimulator';
import { DesktopCanvas } from './components/DesktopCanvas';
import { LaunchToast } from './components/LaunchToast';
import { QuickTerminalWindow } from './components/QuickTerminalWindow';
import { TopEdgeNotch } from './components/TopEdgeNotch';
import { isElectronEnv, launchShortcut, playHapticSound, setSoundEffectsEnabled } from './services/electronService';
import { extractUrlMetadata } from './services/metadataService';
import { prefetchShortcutLogos, resolveLogoUrl } from './services/logoCacheService';

const STORAGE_SHORTCUTS_KEY = 'edgedrop_shortcuts_v2';
const STORAGE_SETTINGS_KEY = 'edgedrop_settings_v2';

export default function App() {
  // Load initial shortcuts
  const [shortcuts, setShortcuts] = useState<ShortcutItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SHORTCUTS_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return INITIAL_SHORTCUTS;
  });

  // Load initial settings
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (saved) {
        const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
        if (!localStorage.getItem('edgedrop_v4_dedup_exts_migrated')) {
          localStorage.setItem('edgedrop_v4_dedup_exts_migrated', '1');
          const deduped = Array.from(
            new Set(Array.isArray(parsed.enabledExtensions) ? parsed.enabledExtensions : [])
          );
          parsed.enabledExtensions = deduped as AppSettings['enabledExtensions'];
        }
        return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_SETTINGS;
  });

  const [windowPresentation, setWindowPresentation] = useState<'edge' | 'center'>(() =>
    new URLSearchParams(window.location.search).get('presentation') === 'center'
      ? 'center'
      : 'edge'
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    () => new URLSearchParams(window.location.search).get('presentation') === 'center'
  );
  const [editingItem, setEditingItem] = useState<ShortcutItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isElectronGuideOpen, setIsElectronGuideOpen] = useState(false);
  const [launchToast, setLaunchToast] = useState<LaunchResult | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isElectron = isElectronEnv();
  const isQuickTerminalMode =
    new URLSearchParams(window.location.search).get('windowMode') === 'quickterminal';
  const isTopNotchMode =
    new URLSearchParams(window.location.search).get('windowMode') === 'topnotch';
  const isEdgeBarMode =
    new URLSearchParams(window.location.search).get('windowMode') === 'edgebar';
  const isMainDockWindow = !isQuickTerminalMode && !isTopNotchMode && !isEdgeBarMode;
  const isCenterPreview = new URLSearchParams(window.location.search).get('presentation') === 'center';
  const isCenterWindow = isCenterPreview && windowPresentation === 'center';
  const didMountToggleRef = useRef(false);
  const suppressNextToggleRef = useRef(false);
  const edgeHoverInFlightRef = useRef(false);

  const showToast = useCallback(
    (toast: LaunchResult, duration = 2200) => {
      if (!isCenterWindow) return;
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setLaunchToast(toast);
      toastTimerRef.current = setTimeout(() => {
        setLaunchToast(null);
        toastTimerRef.current = null;
      }, duration);
    },
    [isCenterWindow]
  );

  // Sync haptic audio preference
  useEffect(() => {
    setSoundEffectsEnabled(settings.soundEffects);
  }, [settings.soundEffects]);

  // Background prefetch & cache all shortcut logos (Center Dock only to avoid redundant startup work)
  useEffect(() => {
    if (!isMainDockWindow || !isCenterPreview) return;
    prefetchShortcutLogos(shortcuts);
  }, [isMainDockWindow, isCenterPreview, shortcuts]);

  // Debounced persist shortcuts
  useEffect(() => {
    if (!isMainDockWindow) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_SHORTCUTS_KEY, JSON.stringify(shortcuts));
        if (isElectron && window.electronAPI) {
          void window.electronAPI.setStore('shortcuts', shortcuts);
        }
      } catch {
        // ignore
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [isMainDockWindow, shortcuts, isElectron]);

  // Debounced persist settings
  useEffect(() => {
    if (!isMainDockWindow) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
        if (isElectron && window.electronAPI) {
          void window.electronAPI.setStore('settings', settings);
        }
      } catch {
        // ignore
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [isMainDockWindow, settings, isElectron]);

  // Sync settings and shortcuts across Edge Dock and Central Dock windows via localStorage storage events
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_SETTINGS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setSettings((prev) => ({ ...prev, ...parsed }));
        } catch {
          // ignore
        }
      } else if (e.key === STORAGE_SHORTCUTS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setShortcuts(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Update dock layout ONLY from Center Dock window when geometry actually changes
  useEffect(() => {
    if (isElectron && isMainDockWindow && isCenterPreview && window.electronAPI) {
      void window.electronAPI.setDockLayout(
        settings.position,
        settings.panelSize,
        settings.panelAlignment
      );
    }
  }, [isElectron, isMainDockWindow, isCenterPreview, settings.position, settings.panelSize, settings.panelAlignment]);

  // Sync global shortcut in Electron when changed
  useEffect(() => {
    if (!isElectron || !isMainDockWindow || !window.electronAPI || !settings.globalShortcut?.trim()) return;
    const timer = setTimeout(() => {
      void window.electronAPI?.registerGlobalShortcut(settings.globalShortcut.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [isElectron, isMainDockWindow, settings.globalShortcut]);

  // Synchronize HTML theme
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else if (settings.theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      // System theme
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        root.classList.add('dark');
        root.classList.remove('light');
      } else {
        root.classList.remove('dark');
        root.classList.add('light');
      }
    }
  }, [settings.theme]);

  // Global keyboard shortcut listeners (Alt+E or custom toggle)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea';

      // Alt+E or Ctrl+Space to toggle
      if (
        ((!isElectron && e.altKey && e.key.toLowerCase() === 'e') ||
          (e.ctrlKey && e.code === 'Space'))
      ) {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
        if (settings.soundEffects) playHapticSound('open');
        return;
      }

      // If sidebar is open and NOT typing in an input: check individual item hotkeys
      if (isSidebarOpen && !isInput) {
        const pressedKey = e.key.toLowerCase();
        const matched = shortcuts.find((s) => s.hotkey && s.hotkey.toLowerCase() === pressedKey);
        if (matched) {
          e.preventDefault();
          handleLaunchShortcut(matched);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isElectron, isSidebarOpen, shortcuts, settings.soundEffects]);

  // Keep the native edge window bounds in sync ONLY from the Edge Dock window
  useEffect(() => {
    if (!isElectron || !isMainDockWindow || isCenterPreview || !window.electronAPI) return;
    if (!didMountToggleRef.current) {
      didMountToggleRef.current = true;
      return;
    }
    if (suppressNextToggleRef.current) {
      suppressNextToggleRef.current = false;
      return;
    }
    void window.electronAPI.toggleWindow(isSidebarOpen);
  }, [isElectron, isMainDockWindow, isCenterPreview, isSidebarOpen]);

  // Electron IPC listeners
  useEffect(() => {
    if (!isElectron || !window.electronAPI) return;

    const cleanupShortcut = window.electronAPI.onGlobalShortcutTriggered(() => {
      setIsSidebarOpen((prev) => !prev);
    });

    const cleanupHover = window.electronAPI.onEdgeHover((hovered) => {
      if (!isCenterPreview && isMainDockWindow) {
        suppressNextToggleRef.current = true;
        setIsSidebarOpen(hovered);
      }
    });
    const cleanupPresentation = window.electronAPI.onWindowPresentation((presentation) => {
      if (!isCenterPreview) {
        setWindowPresentation('edge');
        return;
      }
      setWindowPresentation(presentation);
      setIsSidebarOpen(presentation === 'center');
    });
    const cleanupDockLayout = window.electronAPI.onDockLayout((layout) => {
      setSettings((current) => ({ ...current, ...layout }));
    });
    if (isCenterPreview) {
      setWindowPresentation('center');
      setIsSidebarOpen(true);
    } else {
      setWindowPresentation('edge');
    }

    return () => {
      cleanupShortcut();
      cleanupHover();
      cleanupPresentation();
      cleanupDockLayout();
    };
  }, [isElectron, isCenterPreview]);

  // Launch shortcut handler
  const handleLaunchShortcut = useCallback(
    async (item: ShortcutItem) => {
      if (settings.soundEffects) {
        playHapticSound('launch');
      }

      // Update item stats
      setShortcuts((prev) =>
        prev.map((s) =>
          s.id === item.id
            ? { ...s, launchCount: s.launchCount + 1, lastLaunched: Date.now() }
            : s
        )
      );

      // Execute via electron or browser
      const res = await launchShortcut(item);

      // Toast feedback
      showToast(
        {
          success: res.success,
          message: res.message,
          timestamp: Date.now(),
          item,
        },
        2400
      );

      // Auto dismiss sidebar if not pinned
      if (windowPresentation === 'edge' && !settings.isPinned && !settings.keepOpenOnLaunch) {
        setTimeout(() => {
          setIsSidebarOpen(false);
        }, 200);
      }
    },
    [settings, windowPresentation, showToast]
  );

  // Add new shortcut directly from in-sidebar quick add
  const handleAddShortcutItem = useCallback(
    (itemData: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>) => {
      const newItem: ShortcutItem = {
        ...itemData,
        id: `shortcut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        launchCount: 0,
        lastLaunched: undefined,
        isPinned: false,
      };
      if (newItem.logoUrl) {
        void resolveLogoUrl(newItem.logoUrl);
      }
      setShortcuts((prev) => [newItem, ...prev]);

      showToast({
        success: true,
        message: `Added shortcut: ${newItem.title}`,
        timestamp: Date.now(),
        item: newItem,
      });
    },
    [showToast]
  );

  const handleUpdateShortcutItem = useCallback(
    (
      id: string,
      itemData: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>
    ) => {
      if (itemData.logoUrl) {
        void resolveLogoUrl(itemData.logoUrl);
      }
      setShortcuts((prev) =>
        prev.map((shortcut) =>
          shortcut.id === id
            ? {
                ...shortcut,
                ...itemData,
                isPinned: itemData.isPinned ?? shortcut.isPinned,
                tags: Array.isArray(itemData.tags) ? itemData.tags : shortcut.tags || [],
              }
            : shortcut
        )
      );
      showToast({
        success: true,
        message: `Updated shortcut: ${itemData.title}`,
        timestamp: Date.now(),
        item: {
          ...itemData,
          id,
          launchCount: 0,
        },
      });
    },
    [showToast]
  );

  // Edit save
  const handleSaveEditedShortcut = useCallback(
    (data: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'> & { id?: string }) => {
      if (data.id) {
        setShortcuts((prev) =>
          prev.map((s) => {
            if (s.id !== data.id) return s;
            let logoUrl = data.logoUrl ?? s.logoUrl;
            if (data.category === 'websites' && data.target !== s.target) {
              logoUrl = extractUrlMetadata(data.target).logoUrl;
              void resolveLogoUrl(logoUrl);
            }
            return {
              ...s,
              title: data.title,
              category: data.category,
              target: data.target,
              subtitle: data.subtitle,
              logoUrl,
              icon: data.icon,
              hotkey: data.hotkey,
              tags: data.tags,
            };
          })
        );
      }
    },
    []
  );

  // Delete
  const handleDeleteShortcut = useCallback(
    (id: string) => {
      setShortcuts((prev) => prev.filter((s) => s.id !== id));
      if (settings.soundEffects) playHapticSound('click');
    },
    [settings.soundEffects]
  );

  // Toggle item pin
  const handleTogglePinShortcut = useCallback(
    (id: string) => {
      setShortcuts((prev) =>
        prev.map((s) => (s.id === id ? { ...s, isPinned: !s.isPinned } : s))
      );
      if (settings.soundEffects) playHapticSound('click');
    },
    [settings.soundEffects]
  );

  // Reorder
  const handleReorderShortcuts = useCallback((reordered: ShortcutItem[]) => {
    setShortcuts(reordered);
  }, []);

  // Dropping external link / file with auto-fetch
  const handleDropNewItem = useCallback(
    ({ text, category }: { text: string; category?: ShortcutCategory }) => {
      if (
        text.startsWith('http://') ||
        text.startsWith('https://') ||
        text.includes('.com') ||
        text.includes('.org') ||
        text.includes('.app') ||
        text.includes('.io') ||
        text.includes('.dev')
      ) {
        const meta = extractUrlMetadata(text);
        void resolveLogoUrl(meta.logoUrl);
        const newItem: ShortcutItem = {
          id: `drop-${Date.now()}`,
          title: meta.title,
          category: 'websites',
          target: meta.url,
          subtitle: `${meta.title} Web`,
          logoUrl: meta.logoUrl,
          icon: 'globe',
          hotkey: meta.title.charAt(0).toLowerCase(),
          tags: ['web', 'auto-fetched'],
          launchCount: 0,
          lastLaunched: undefined,
          isPinned: false,
        };
        setShortcuts((prev) => [newItem, ...prev]);
        showToast({
          success: true,
          message: `Auto-fetched ${meta.title} with cached logo`,
          timestamp: Date.now(),
          item: newItem,
        });
        return;
      }

      let determinedCategory: ShortcutCategory = category || 'apps';
      let title = text.split(/[/\\]/).pop() || text;
      let icon = 'laptop';

      if (text.startsWith('~/') || text.startsWith('/') || text.includes('\\')) {
        determinedCategory = 'files';
        icon = text.includes('.') ? 'file-text' : 'folder';
      }

      const newItem: ShortcutItem = {
        id: `drop-${Date.now()}`,
        title,
        category: determinedCategory,
        target: text,
        subtitle: text,
        icon,
        tags: ['quick-drop'],
        launchCount: 0,
        lastLaunched: undefined,
        isPinned: false,
      };

      setShortcuts((prev) => [newItem, ...prev]);
      showToast({
        success: true,
        message: `Added new ${determinedCategory} shortcut`,
        timestamp: Date.now(),
        item: newItem,
      });
    },
    [showToast]
  );

  // Reset defaults
  const handleResetDefaults = () => {
    if (confirm('Reset all shortcuts to the default starter set?')) {
      setShortcuts(INITIAL_SHORTCUTS);
      setSettings(DEFAULT_SETTINGS);
      if (settings.soundEffects) playHapticSound('launch');
    }
  };

  if (isQuickTerminalMode) {
    return (
      <div className="w-screen h-screen p-1 bg-transparent overflow-hidden">
        <QuickTerminalWindow />
      </div>
    );
  }

  if (isEdgeBarMode) {
    const isRight = settings.position !== 'left';
    const triggerEdgeOpen = () => {
      if (edgeHoverInFlightRef.current) return;
      edgeHoverInFlightRef.current = true;
      void window.electronAPI?.toggleWindow?.(true);
      setTimeout(() => {
        edgeHoverInFlightRef.current = false;
      }, 450);
    };
    return (
      <div
        className={`w-screen h-screen bg-transparent overflow-hidden flex items-center ${
          isRight ? 'justify-end pr-0' : 'justify-start pl-0'
        }`}
        onMouseEnter={triggerEdgeOpen}
        onClick={triggerEdgeOpen}
        title="Hover to open QuickApps Edge Dock"
      >
        <div
          className={`group relative h-28 w-[6px] hover:w-[10px] transition-all duration-150 cursor-pointer overflow-hidden shadow-[0_0_12px_rgba(139,92,246,0.5)] border border-black/20 dark:border-white/30 bg-slate-900/75 dark:bg-zinc-900/80 ${
            isRight ? 'rounded-l-full rounded-r-none' : 'rounded-r-full rounded-l-none'
          }`}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-indigo-500/85 via-violet-400/85 to-sky-400/85 opacity-80 group-hover:opacity-100" />
          <div className="absolute inset-x-0 -inset-y-full bg-gradient-to-b from-transparent via-white/90 to-transparent ed-edge-wave-indicator" />
        </div>
      </div>
    );
  }

  if (isTopNotchMode) {
    return (
      <div className="w-screen h-screen bg-transparent overflow-hidden flex items-start justify-center">
        <TopEdgeNotch
          settings={settings}
          shortcuts={shortcuts}
          onLaunch={handleLaunchShortcut}
          onOpenEdge={() => {
            void window.electronAPI?.setWindowPresentation?.('edge');
          }}
          onOpenExtension={(extId) => {
            void window.electronAPI?.setWindowPresentation?.('center', extId);
          }}
          isElectronWindow={true}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-screen overflow-hidden select-none font-sans ${
        isCenterWindow
          ? 'flex min-w-0 items-center justify-center p-0 bg-transparent'
          : isElectron
            ? 'w-full bg-transparent'
            : 'bg-slate-950'
      }`}
    >
      {/* Background Desktop Simulation (Active in web preview; invisible in pure Electron) */}
      {!isElectron && !isCenterPreview && (
        <DesktopCanvas
          onTriggerEdgeHover={() => setIsSidebarOpen(true)}
          onLaunchDemo={handleLaunchShortcut}
          edgePosition={settings.position}
          isSidebarOpen={isSidebarOpen}
          onDropShortcut={handleDropNewItem}
        />
      )}

      {/* TopEdge Notch (Dynamic Island) in Web Preview / Canvas */}
      {!isElectron && !isCenterPreview && settings.showTopNotch !== false && (
        <TopEdgeNotch
          settings={settings}
          shortcuts={shortcuts}
          onLaunch={handleLaunchShortcut}
          onOpenEdge={() => setIsSidebarOpen(true)}
          onOpenExtension={(_extId) => {
            setWindowPresentation('center');
          }}
          isElectronWindow={false}
        />
      )}

      {/* Top Preview Bar (Only in web preview mode and when user hasn't hidden it) */}
      {!isElectron && !isCenterPreview && settings.showPreviewChrome && (
        <DesktopSimulator
          settings={settings}
          shortcuts={shortcuts}
          isOpen={isSidebarOpen}
          onToggleOpen={() => setIsSidebarOpen((prev) => !prev)}
          onUpdateSettings={(newVals) => setSettings((prev) => ({ ...prev, ...newVals }))}
          onOpenElectronGuide={() => setIsElectronGuideOpen(true)}
          onLaunch={handleLaunchShortcut}
        />
      )}

      {/* When user hides preview bar, show tiny discreet toggle */}
      {!isElectron && !isCenterPreview && !settings.showPreviewChrome && (
        <button
          type="button"
          onClick={() => setSettings((prev) => ({ ...prev, showPreviewChrome: true }))}
          className="fixed top-2.5 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-full text-[10px] font-mono font-medium bg-black/40 hover:bg-black/80 text-zinc-400 hover:text-white border border-white/10 backdrop-blur-md transition-all shadow-md"
        >
          Show Preview Bar
        </button>
      )}

      {/* The Core EdgeDrop Sidebar with in-panel settings and in-panel quick add */}
      <XedSidebar
        shortcuts={shortcuts}
        settings={settings}
        presentation={isCenterWindow ? 'center' : 'edge'}
        isOpen={isSidebarOpen}
        onToggleOpen={setIsSidebarOpen}
        onReturnToEdge={() => {
          if (isElectron) {
            void window.electronAPI?.setWindowPresentation('edge');
          } else {
            setWindowPresentation('edge');
            setIsSidebarOpen(true);
          }
        }}
        onOpenInCenter={(extId) => {
          if (isElectron) {
            void window.electronAPI?.setWindowPresentation('center', extId);
          } else {
            setWindowPresentation('center');
          }
        }}
        onLaunch={handleLaunchShortcut}
        onAddShortcutItem={handleAddShortcutItem}
        onUpdateShortcutItem={handleUpdateShortcutItem}
        onEditShortcut={(item) => {
          setEditingItem(item);
          setIsEditModalOpen(true);
        }}
        onDeleteShortcut={handleDeleteShortcut}
        onTogglePinShortcut={handleTogglePinShortcut}
        onReorderShortcuts={handleReorderShortcuts}
        onUpdateSettings={(newVals) => setSettings((prev) => ({ ...prev, ...newVals }))}
        onImportShortcuts={(imported) => setShortcuts(imported)}
        onResetDefaults={handleResetDefaults}
        onToggleTheme={() =>
          setSettings((prev) => ({
            ...prev,
            theme: prev.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        onToggleSidebarPin={() =>
          setSettings((prev) => ({
            ...prev,
            isPinned: !prev.isPinned,
          }))
        }
        onDropNewItem={handleDropNewItem}
      />

      {/* Edit Shortcut Modal (Used when user clicks edit icon on an item) */}
      <AddEditModal
        isOpen={isEditModalOpen}
        initialItem={editingItem}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveEditedShortcut}
        onDelete={handleDeleteShortcut}
      />

      {/* Electron Setup & Packaging Guide Modal */}
      <ElectronGuideModal
        isOpen={isElectronGuideOpen}
        onClose={() => setIsElectronGuideOpen(false)}
      />

      {/* Launch Feedback Toast (Center Dock Only) */}
      {isCenterWindow && (
        <LaunchToast toast={launchToast} onDismiss={() => setLaunchToast(null)} />
      )}
    </div>
  );
}
