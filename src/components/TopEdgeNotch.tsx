import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import lottie from 'lottie-web';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  Sun,
  Cloud,
  CloudRain,
  Snowflake,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Camera,
  ScanText,
  ClipboardList,
  Search,
  Check,
  Plus,
  RotateCcw,
  ExternalLink,
  Trash2,
  Copy,
  Clock,
  FlipHorizontal,
  Globe,
  Music,
  Folder,
  Layers,
  Pin,
  AppWindow,
  FileText,
  Settings,
  Palette,
  Smile,
  Link as LinkIcon,
  Type,
  Image as ImageIcon,
  Flower2,
  Pencil,
  FolderOpen,
  FilePlus,
  FolderPlus,
  Flame,
  Bot,
  Battery,
  BatteryCharging,
  LayoutGrid,
  Gauge,
  SlidersHorizontal,
  Bluetooth,
  Coffee,
  Power,
  Lock,
  Moon,
  Bell,
  Calendar,
  Video,
  ListMusic,
  Laptop,
  Home,
} from 'lucide-react';
import {
  ShortcutItem,
  AppSettings,
  NotchSlideConfig,
  PinboardItemMeta,
  HabitItem,
  AiProviderLimitInfo,
  ImageFormat,
  EverythingSearchItem,
} from '../types';
import { CachedLogo } from './CachedLogo';
import { useMusicPlayer } from '../services/musicPlayerService';
import { useSharedPomodoro } from '../services/pomodoroService';
import {
  playHapticSound,
  broadcastTasksUpdate,
  subscribeTasksUpdates,
  subscribeClipboardUpdates,
  copyClipboardItem,
  clearClipboardItems,
  getClipboardItems,
  getSystemMediaNow,
  controlSystemMedia,
  SystemMediaSession,
  getFilePathFromDrop,
  inspectPinboardPaths,
  pickSystemFile,
  pickSystemFolder,
  revealInExplorer,
  setTopNotchAlwaysOnTop,
  setTopNotchPinnedRight,
  setTopNotchBounds,
  spotifyFetch,
  oauthStatus,
  pushNotchNotification,
  getAiLimits,
  convertImagesBatch,
  readBinaryFile,
  saveBinaryFile,
  captureDesktopScreen,
  listDesktopCaptureSources,
  searchEverything,
  launchShortcut,
  quickControlsGet,
  quickControlsAction,
} from '../services/electronService';
import {
  HABITS_CHANNEL,
  loadHabitsFromStorage,
  saveAndBroadcastHabits,
  getCurrentWeekKeys,
  getRecentDateKeys,
  computeStreak,
  toDateKey,
} from '../extensions/QuickHabitsExtension';
import { DEEPSEEK_KEY_STORAGE } from '../extensions/AiLimitsExtension';
import { extractUrlMetadata } from '../services/metadataService';
import amongUsAnimationData from '../assets/among_us_lottie.json';

interface TopEdgeNotchProps {
  shortcuts?: ShortcutItem[];
  settings?: AppSettings;
  onLaunch?: (item: ShortcutItem) => void;
  onOpenEdge?: () => void;
  onOpenExtension?: (id: string) => void;
  isElectronWindow?: boolean;
}

interface NotchWeather {
  temp: number;
  code: number;
  city: string;
}

interface NotchTask {
  id: string;
  title: string;
  completed: boolean;
  priority?: 'high' | 'med' | 'low';
  createdAt?: number;
}

interface QuickCaptureLink {
  url: string;
  title: string;
  domain: string;
  logoUrl?: string;
}

interface QuickCaptureItem {
  id: string;
  type: 'link' | 'text';
  text: string;
  url?: string;
  title?: string;
  domain?: string;
  logoUrl?: string;
  links?: QuickCaptureLink[];
  createdAt: number;
}

const TASKS_STORAGE_KEY = 'quickapps_ext_tasks_v1';
const WEATHER_CACHE_KEY = 'quickapps_notch_weather_cache_v1';
const CAPTURE_STORAGE_KEY = 'quickapps_quickcapture_minimal_v1';
const SETTINGS_STORAGE_KEY = 'edgedrop_settings_v2';
const SHORTCUTS_STORAGE_KEY = 'edgedrop_shortcuts_v2';
const PINBOARD_STORAGE_KEY = 'quickapps_ext_pinboard_v1';
const PINBOARD_SHELF_CHANNEL = 'quickapps_pinboard_shelf_v1';

const DEFAULT_NOTCH_SLIDES: NotchSlideConfig[] = [
  { id: 'music', name: 'Now Playing', description: 'Spotify, YouTube Music & system media player', enabled: true },
  { id: 'glance', name: 'Home & Focus', description: 'Calendar agenda, mini month, focus dial & meeting radar', enabled: true },
  { id: 'notifications', name: 'Notifications', description: 'Live system & QuickApps activity ticker', enabled: true },
  { id: 'favorites', name: 'Favorites Grid', description: 'Pinned apps, websites, folders, and extensions', enabled: true },
  { id: 'cue', name: 'Cue (Capture)', description: 'Quick note taking, link cards, and Among Us helper', enabled: true },
  { id: 'clipboard', name: 'Clipboard Vault', description: 'Recent clipboard history and quick re-copy', enabled: true },
  { id: 'shelf', name: 'File Shelf', description: 'Drop files & folders here — synced with Pinboard', enabled: true },
  { id: 'habits', name: 'QuickHabits', description: 'Top 3 habit streaks with GitHub-style weekly squares', enabled: true },
  { id: 'ailimits', name: 'AI Limits', description: 'Live Claude, Codex, Antigravity, DeepSeek & opencode limits', enabled: true },
];

function getWeatherIcon(code: number, className = 'w-3.5 h-3.5') {
  if (code === 0) return <Sun className={`${className} text-amber-400`} />;
  if (code >= 71) return <Snowflake className={`${className} text-sky-300`} />;
  if (code >= 51) return <CloudRain className={`${className} text-sky-400`} />;
  return <Cloud className={`${className} text-zinc-300`} />;
}

// Floating Among Us Lottie that acts as the Interactive Save Button
const AmongUsFloatingButton: React.FC<{
  className?: string;
  onClick?: () => void;
  title?: string;
}> = ({ className = 'w-20 h-20', onClick, title = 'Save to Cue' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const anim = lottie.loadAnimation({
      container: containerRef.current,
      renderer: 'svg',
      loop: true,
      autoplay: true,
      animationData: amongUsAnimationData,
    });
    return () => {
      anim.destroy();
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="group relative flex items-center justify-center cursor-pointer transition-all hover:scale-110 active:scale-95 outline-none select-none"
    >
      <div
        ref={containerRef}
        className={`${className} shrink-0 transition-all`}
      />
      <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-white text-black text-[9px] font-mono font-bold tracking-wider uppercase shadow">
        Save
      </span>
    </button>
  );
};

export const TopEdgeNotch: React.FC<TopEdgeNotchProps> = ({
  shortcuts = [],
  settings,
  onLaunch,
  onOpenExtension,
  isElectronWindow = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [liveSettings, setLiveSettings] = useState<AppSettings | null>(() => {
    if (settings) return settings;
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  useEffect(() => {
    if (settings) {
      setLiveSettings(settings);
    }
  }, [settings]);

  useEffect(() => {
    const unsub = window.electronAPI?.onSettingsUpdated?.((updated: AppSettings) => {
      if (updated) setLiveSettings(updated);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  // Read latest settings for slides config
  const currentSettings = liveSettings;

  // Active / enabled configured slides (merge any newly introduced defaults like 'shelf')
  const activeSlides = useMemo(() => {
    const rawSlides: NotchSlideConfig[] = currentSettings?.notchSlides || DEFAULT_NOTCH_SLIDES;
    const merged = [...rawSlides];
    for (const def of DEFAULT_NOTCH_SLIDES) {
      if (!merged.some((s) => s.id === def.id)) {
        if (def.id === 'music') {
          merged.unshift(def);
        } else {
          merged.push(def);
        }
      }
    }
    const enabled = merged.filter((s: NotchSlideConfig) => s.enabled);
    return enabled.length > 0 ? enabled : DEFAULT_NOTCH_SLIDES;
  }, [currentSettings]);

  // Clamp current slide index
  useEffect(() => {
    if (slideIndex >= activeSlides.length) {
      setSlideIndex(Math.max(0, activeSlides.length - 1));
    }
  }, [activeSlides, slideIndex]);

  // Weather state
  const [weather, setWeather] = useState<NotchWeather | null>(() => {
    try {
      const cached = localStorage.getItem(WEATHER_CACHE_KEY);
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  // Tasks state (Synced with TasksExtension via 2-way event broadcast)
  const [tasks, setTasks] = useState<NotchTask[]>(() => {
    try {
      const saved = localStorage.getItem(TASKS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      { id: 'task-1', title: 'Review pull requests', completed: false, priority: 'high', createdAt: Date.now() },
      { id: 'task-2', title: 'Ship sprint build', completed: false, priority: 'med', createdAt: Date.now() },
    ];
  });
  const [newTaskInput, setNewTaskInput] = useState('');
  const [isAddingTask, setIsAddingTask] = useState(false);

  // Subscribe to real-time task updates from TasksExtension
  useEffect(() => {
    const unsub = subscribeTasksUpdates((updatedTasks) => {
      if (Array.isArray(updatedTasks)) {
        setTasks(updatedTasks);
      }
    });
    return () => unsub();
  }, []);

  // Music Player Service + Windows System Media (browser / desktop apps)
  const { currentTrack, playing, togglePlayback, playNext, playPrevious } = useMusicPlayer();
  const [systemMedia, setSystemMedia] = useState<SystemMediaSession | null>(null);

  useEffect(() => {
    if (!isElectronWindow) return;
    let cancelled = false;
    const pollSystemMedia = async () => {
      const session = await getSystemMediaNow();
      if (!cancelled) {
        setSystemMedia(session);
      }
    };
    void pollSystemMedia();
    const intervalMs = isExpanded ? 3000 : 6000;
    const timer = setInterval(pollSystemMedia, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isElectronWindow, isExpanded]);

  const useInternalTrack = Boolean(currentTrack && (playing || !systemMedia?.title));
  const effectiveTrackTitle = useInternalTrack
    ? currentTrack?.name
    : systemMedia?.title || currentTrack?.name || 'Last Train Home';
  const effectiveTrackArtist = useInternalTrack
    ? currentTrack?.artist
    : systemMedia?.artist || currentTrack?.artist || 'Late Night Tapes';
  const effectiveTrackAlbum = useInternalTrack
    ? currentTrack?.album
    : systemMedia?.album || systemMedia?.appName || currentTrack?.album || 'lo.cafe, Haru';
  const effectiveTrackCover = useInternalTrack
    ? currentTrack?.coverUrl || (currentTrack as any)?.imageUrl || (currentTrack as any)?.thumbnailUrl
    : systemMedia?.thumbnailDataUrl ||
      currentTrack?.coverUrl ||
      (currentTrack as any)?.imageUrl ||
      (currentTrack as any)?.thumbnailUrl;
  const effectivePlaying = useInternalTrack ? playing : Boolean(systemMedia?.playing);

  const handleMediaAction = async (action: 'playpause' | 'next' | 'previous') => {
    playHapticSound('click');
    if (useInternalTrack) {
      if (action === 'playpause') togglePlayback();
      else if (action === 'next') playNext();
      else playPrevious();
      return;
    }
    if (systemMedia?.title) {
      await controlSystemMedia(action);
      setTimeout(async () => {
        const refreshed = await getSystemMediaNow();
        setSystemMedia(refreshed);
      }, 280);
      return;
    }
    if (action === 'playpause') togglePlayback();
    else if (action === 'next') playNext();
    else playPrevious();
  };

  // Linked Pomodoro Service
  const sharedPomo = useSharedPomodoro();
  const [showPomoPresets, setShowPomoPresets] = useState(false);

  // QuickCapture / Cue state (2 modes: editing & previewing)
  const [captureInput, setCaptureInput] = useState('');
  const [captureItems, setCaptureItems] = useState<QuickCaptureItem[]>(() => {
    try {
      const raw = localStorage.getItem(CAPTURE_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [
      {
        id: 'c-1',
        type: 'link',
        text: 'https://github.com/voidtools/everything',
        url: 'https://github.com/voidtools/everything',
        title: 'Everything Search by Voidtools',
        domain: 'github.com',
        logoUrl: 'https://www.google.com/s2/favicons?domain=github.com&sz=128',
        createdAt: Date.now() - 3600000,
      },
      {
        id: 'c-2',
        type: 'text',
        text: 'A race condition is when multiple processes access shared resources concurrently.',
        createdAt: Date.now() - 7200000,
      },
    ];
  });
  const [cueMode, setCueMode] = useState<'editing' | 'previewing'>(() =>
    captureItems.length > 0 ? 'previewing' : 'editing'
  );
  const [activeCueId, setActiveCueId] = useState<string | null>(() => captureItems[0]?.id || null);
  const [editingCueId, setEditingCueId] = useState<string | null>(null);

  // Pinboard File Shelf state (2-way synced with PinboardExtension)
  const [shelfItems, setShelfItems] = useState<PinboardItemMeta[]>(() => {
    try {
      const saved = localStorage.getItem(PINBOARD_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [isShelfDragOver, setIsShelfDragOver] = useState(false);

  const syncShelfItems = useCallback((next: PinboardItemMeta[]) => {
    setShelfItems(next);
    try {
      localStorage.setItem(PINBOARD_STORAGE_KEY, JSON.stringify(next));
    } catch {}
    try {
      const ch = new BroadcastChannel(PINBOARD_SHELF_CHANNEL);
      ch.postMessage({ type: 'SYNC', items: next });
      ch.close();
    } catch {}
  }, []);

  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(PINBOARD_SHELF_CHANNEL);
      ch.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && Array.isArray(event.data.items)) {
          setShelfItems(event.data.items);
        }
      };
    } catch {}
    return () => ch?.close();
  }, []);

  const addPathsToShelf = useCallback(
    async (rawPaths: string[]) => {
      const uniqueNew = rawPaths.filter(
        (p) => p && !shelfItems.some((existing) => existing.path.toLowerCase() === p.toLowerCase())
      );
      if (uniqueNew.length === 0) return;
      const inspected = await inspectPinboardPaths(uniqueNew);
      syncShelfItems([...inspected, ...shelfItems]);
      playHapticSound('drop');
    },
    [shelfItems, syncShelfItems]
  );

  const handleShelfDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsShelfDragOver(false);
      const droppedPaths: string[] = [];
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        for (let i = 0; i < e.dataTransfer.files.length; i++) {
          const f = e.dataTransfer.files[i];
          const p = getFilePathFromDrop(f) || f.name;
          if (p) droppedPaths.push(p);
        }
      } else {
        const text = e.dataTransfer.getData('text/plain');
        if (text) droppedPaths.push(...text.split(/\r?\n/).filter(Boolean));
      }
      if (droppedPaths.length > 0) {
        await addPathsToShelf(droppedPaths);
      }
    },
    [addPathsToShelf]
  );

  // QuickHabits state (2-way synced with QuickHabitsExtension)
  const [habits, setHabits] = useState<HabitItem[]>(() => loadHabitsFromStorage());
  const [habitWeekIndex, setHabitWeekIndex] = useState<number>(3); // 0=W1 .. 3=W4 (current week)
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(HABITS_CHANNEL);
      ch.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && Array.isArray(event.data.habits)) {
          setHabits(event.data.habits);
        }
      };
    } catch {}
    return () => ch?.close();
  }, []);

  const toggleHabitDate = useCallback(
    (habitId: string, dateKey: string) => {
      playHapticSound('click');
      const next = habits.map((h) => {
        if (h.id !== habitId) return h;
        const exists = h.completedDates.includes(dateKey);
        return {
          ...h,
          completedDates: exists
            ? h.completedDates.filter((d) => d !== dateKey)
            : [...h.completedDates, dateKey],
        };
      });
      setHabits(next);
      saveAndBroadcastHabits(next);
    },
    [habits]
  );

  // AI Limits Tracker state (Claude, Codex, Antigravity, DeepSeek, opencode-go)
  const [aiProviders, setAiProviders] = useState<AiProviderLimitInfo[]>([]);
  const [activeAiIdx, setActiveAiIdx] = useState(0);
  useEffect(() => {
    if (!isElectronWindow) return;
    let cancelled = false;
    const loadAi = async () => {
      let dsKey = '';
      try {
        dsKey = localStorage.getItem(DEEPSEEK_KEY_STORAGE) || '';
      } catch {}
      const list = await getAiLimits(dsKey || undefined);
      if (!cancelled && Array.isArray(list)) {
        const installed = list.filter((p) => p.installed || p.authenticated);
        setAiProviders(installed.length > 0 ? installed : list);
      }
    };
    void loadAi();
    if (!isExpanded) return;
    const timer = setInterval(loadAi, 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isElectronWindow, isExpanded]);

  // Battery Status, Mini-Bar Pin Over Fullscreen, & Expanded Pin-Open-at-Center state
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [batteryCharging, setBatteryCharging] = useState(false);
  const [isNotchPinned, setIsNotchPinned] = useState(false);
  const [miniBarAlwaysOnTop, setMiniBarAlwaysOnTop] = useState<boolean>(
    () => currentSettings?.topNotchAlwaysOnTop !== false
  );

  useEffect(() => {
    if (typeof currentSettings?.topNotchAlwaysOnTop === 'boolean') {
      setMiniBarAlwaysOnTop(currentSettings.topNotchAlwaysOnTop);
    }
  }, [currentSettings?.topNotchAlwaysOnTop]);

  // Fav Extensions Inline Tray State (MoodDrop, Image Conv, PDF Conv, Studio)
  const [activeFavTray, setActiveFavTray] = useState<
    'mooddrop' | 'imageconverter' | 'pdfconverter' | 'screenshot' | null
  >(null);

  // MoodDrop Tray (2-way synced with MoodDropExtension)
  const [moodItems, setMoodItems] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem('quickapps_ext_mooddrop_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [moodInput, setMoodInput] = useState('');
  const [moodCopiedId, setMoodCopiedId] = useState('');
  const [isMoodDragOver, setIsMoodDragOver] = useState(false);

  const syncMoodItems = useCallback((next: any[]) => {
    setMoodItems(next);
    try {
      localStorage.setItem('quickapps_ext_mooddrop_v1', JSON.stringify(next));
    } catch {}
    try {
      const ch = new BroadcastChannel('quickapps_mooddrop_v1');
      ch.postMessage({ type: 'SYNC', items: next });
      ch.close();
    } catch {}
  }, []);

  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('quickapps_mooddrop_v1');
      ch.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && Array.isArray(event.data.items)) {
          setMoodItems(event.data.items);
        }
      };
    } catch {}
    return () => ch?.close();
  }, []);

  // Image Converter Tray
  const [imgQueue, setImgQueue] = useState<{ path: string; name: string; outPath?: string }[]>([]);
  const [imgFormat, setImgFormat] = useState<ImageFormat>('webp');
  const [imgQuality, setImgQuality] = useState<number>(85);
  const [isImgDragOver, setIsImgDragOver] = useState(false);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgStatus, setImgStatus] = useState('');

  // PDF Converter Tray
  const [pdfQueue, setPdfQueue] = useState<{ id: string; path: string; name: string; ext: string }[]>([]);
  const [pdfMode, setPdfMode] = useState<'merge' | 'img2pdf' | 'rotate'>('merge');
  const [isPdfDragOver, setIsPdfDragOver] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfStatus, setPdfStatus] = useState('');
  const [pdfOutPath, setPdfOutPath] = useState<string | null>(null);

  // Screenshot Studio Tray
  const [shotRecent, setShotRecent] = useState<{ id: string; dataUrl: string; title: string; createdAt: number }[]>(
    () => {
      try {
        const saved = localStorage.getItem('quickapps_notch_recent_shots_v1');
        if (saved) return JSON.parse(saved);
      } catch {}
      return [];
    }
  );
  const [shotWindowSources, setShotWindowSources] = useState<{ id: string; name: string; dataUrl: string }[]>([]);
  const [showShotWindowPicker, setShowShotWindowPicker] = useState(false);

  const pushRecentShot = useCallback(
    (dataUrl: string, title: string) => {
      const next = [{ id: `shot-${Date.now()}`, dataUrl, title, createdAt: Date.now() }, ...shotRecent].slice(0, 8);
      setShotRecent(next);
      try {
        localStorage.setItem('quickapps_notch_recent_shots_v1', JSON.stringify(next));
      } catch {}
    },
    [shotRecent]
  );

  // Always reset QuickHabits to current month half (1-15 vs 16-end) when entering habits slide
  useEffect(() => {
    if (activeSlides[slideIndex]?.id === 'habits') {
      const todayDate = new Date().getDate();
      setHabitWeekIndex(todayDate <= 15 ? 0 : 1);
    }
  }, [slideIndex, isExpanded, activeSlides]);

  useEffect(() => {
    let batteryRef: any = null;
    const updateBattery = () => {
      if (!batteryRef) return;
      setBatteryLevel(Math.round(batteryRef.level * 100));
      setBatteryCharging(Boolean(batteryRef.charging));
    };
    if (typeof navigator !== 'undefined' && typeof (navigator as any).getBattery === 'function') {
      (navigator as any)
        .getBattery()
        .then((b: any) => {
          batteryRef = b;
          updateBattery();
          b.addEventListener('levelchange', updateBattery);
          b.addEventListener('chargingchange', updateBattery);
        })
        .catch(() => {});
    }
    return () => {
      if (batteryRef) {
        batteryRef.removeEventListener?.('levelchange', updateBattery);
        batteryRef.removeEventListener?.('chargingchange', updateBattery);
      }
    };
  }, []);

  // Clipboard Vault state (Synced in real-time)
  const [clipboardItems, setClipboardItems] = useState<any[]>([]);
  const [clipboardFilter, setClipboardFilter] = useState<'all' | 'text' | 'link' | 'image' | 'files' | 'color' | 'emoji'>('all');
  const [clipboardSearch, setClipboardSearch] = useState('');

  const notchRef = useRef<HTMLDivElement | null>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Weather fetcher
  useEffect(() => {
    if (!weather) {
      void (async () => {
        try {
          const locRes = await fetch('https://ipapi.co/json/').catch(() => null);
          let lat = 40.7128;
          let lon = -74.006;
          let city = 'Local';
          if (locRes && locRes.ok) {
            const loc = await locRes.json();
            if (loc.latitude && loc.longitude) {
              lat = loc.latitude;
              lon = loc.longitude;
              city = loc.city || loc.region || 'Local';
            }
          }
          const weatherRes = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&timezone=auto`
          );
          if (weatherRes.ok) {
            const data = await weatherRes.json();
            const currentW = data.current_weather;
            const wData: NotchWeather = {
              temp: Math.round(currentW.temperature),
              code: currentW.weathercode,
              city,
            };
            setWeather(wData);
            localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(wData));
          }
        } catch {}
      })();
    }
  }, [weather]);

  // Load and subscribe to Clipboard updates
  const loadClipboard = useCallback(async () => {
    const list = await getClipboardItems();
    if (Array.isArray(list)) {
      setClipboardItems(list);
    }
  }, []);

  useEffect(() => {
    void loadClipboard();
    const unsub = subscribeClipboardUpdates((items) => {
      if (Array.isArray(items)) {
        setClipboardItems(items);
      }
    });
    return () => unsub();
  }, [loadClipboard]);

  // Live Notifications (system + QuickApps actions)
  const [notchNotifications, setNotchNotifications] = useState<
    Array<{ id: string; title: string; source: string; timestamp: number }>
  >([]);
  const [activeMiniNotif, setActiveMiniNotif] = useState<{
    id: string;
    title: string;
    source: string;
    timestamp: number;
  } | null>(null);
  const miniNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    const api = (window as any).electronAPI;
    if (api?.listNotifications) {
      void api.listNotifications().then((list: any[]) => {
        if (mounted && Array.isArray(list)) {
          setNotchNotifications(list);
        }
      });
    }
    const unsub = api?.onNotificationPushed?.((item: any) => {
      if (!mounted || !item) return;
      setNotchNotifications((prev) => [item, ...prev.filter((x) => x.id !== item.id)].slice(0, 30));
      setActiveMiniNotif(item);
      if (miniNotifTimerRef.current) clearTimeout(miniNotifTimerRef.current);
      miniNotifTimerRef.current = setTimeout(() => {
        if (mounted) setActiveMiniNotif(null);
      }, 4500);
    });
    const checkReminders = () => {
      try {
        const raw = JSON.parse(localStorage.getItem('quickapps_reminders_v1') || '[]');
        if (!Array.isArray(raw) || raw.length === 0) return;
        const now = Date.now();
        let changed = false;
        const updated = raw.map((rem: any) => {
          if (!rem.completed && !rem.notified && Number(rem.dueAt) <= now) {
            changed = true;
            void pushNotchNotification(String(rem.title || 'Reminder due'), 'Reminder');
            return { ...rem, notified: true };
          }
          return rem;
        });
        if (changed) {
          localStorage.setItem('quickapps_reminders_v1', JSON.stringify(updated));
        }
      } catch {}
    };
    checkReminders();
    const remTimer = setInterval(checkReminders, 15000);
    return () => {
      mounted = false;
      clearInterval(remTimer);
      if (miniNotifTimerRef.current) clearTimeout(miniNotifTimerRef.current);
      unsub?.();
    };
  }, []);

  // Calendar events & 1-click Meeting Radar
  const [notchCalEvents, setNotchCalEvents] = useState<
    Array<{ id: string; title: string; start: string; end?: string; color?: string; joinUrl?: string }>
  >([]);

  const loadNotchCalendarEvents = useCallback(() => {
    try {
      const merged: Array<{ id: string; title: string; start: string; end?: string; color?: string; joinUrl?: string }> = [];
      const googleRaw = localStorage.getItem('quickapps_google_calendar_events_v1');
      if (googleRaw) {
        const parsed = JSON.parse(googleRaw);
        if (Array.isArray(parsed)) {
          for (const ev of parsed) {
            const start = ev.start?.dateTime || ev.start?.date || ev.start || '';
            const end = ev.end?.dateTime || ev.end?.date || ev.end || '';
            const joinUrl =
              ev.hangoutLink ||
              ev.conferenceData?.entryPoints?.find((e: any) => e.entryPointType === 'video')?.uri ||
              (typeof ev.location === 'string' && /https?:\/\//i.test(ev.location) ? ev.location : undefined);
            if (start) {
              merged.push({
                id: String(ev.id || Math.random()),
                title: ev.summary || ev.title || 'Untitled Event',
                start,
                end,
                color: '#6366f1',
                joinUrl,
              });
            }
          }
        }
      }
      const localRaw = localStorage.getItem('quickapps_ext_calendar_v1');
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (Array.isArray(parsed)) {
          for (const ev of parsed) {
            if (ev.date || ev.start) {
              merged.push({
                id: String(ev.id || Math.random()),
                title: ev.title || 'Event',
                start: ev.start || `${ev.date}T${ev.time || '09:00'}:00`,
                color: ev.color || '#f59e0b',
                joinUrl: ev.joinUrl,
              });
            }
          }
        }
      }
      setNotchCalEvents(merged);
    } catch {}
  }, []);

  useEffect(() => {
    loadNotchCalendarEvents();
    const timer = setInterval(loadNotchCalendarEvents, 30000);
    return () => clearInterval(timer);
  }, [loadNotchCalendarEvents, isExpanded]);

  const upcomingMeeting = useMemo(() => {
    const now = currentTime.getTime();
    return notchCalEvents.find((ev) => {
      if (!ev.joinUrl) return false;
      const t = new Date(ev.start).getTime();
      if (Number.isNaN(t)) return false;
      const diffMin = (t - now) / 60000;
      return diffMin <= 15 && diffMin >= -10;
    });
  }, [notchCalEvents, currentTime]);

  // Music Source Switcher (System / YouTube Music / Spotify)
  const [musicSource, setMusicSource] = useState<'system' | 'ytmusic' | 'spotify'>('system');
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyPlayingState, setSpotifyPlayingState] = useState<{
    title: string;
    artist: string;
    cover: string;
    isPlaying: boolean;
    progressMs: number;
    durationMs: number;
  } | null>(null);

  const activeSlideId = activeSlides[slideIndex]?.id || 'glance';

  useEffect(() => {
    if (activeSlideId !== 'music' && !isExpanded) return;
    let cancelled = false;
    void oauthStatus('spotify').then((st) => {
      if (!cancelled) setSpotifyConnected(Boolean(st?.connected));
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlideId, isExpanded]);

  useEffect(() => {
    if (musicSource !== 'spotify' || !spotifyConnected || !isExpanded) return;
    let cancelled = false;
    const pollSpotify = async () => {
      try {
        const res = await spotifyFetch('/me/player/currently-playing');
        if (!cancelled && res?.ok && res?.data?.item) {
          const item = res.data.item;
          setSpotifyPlayingState({
            title: item.name || 'Spotify Track',
            artist: (item.artists || []).map((a: any) => a.name).join(', ') || 'Spotify',
            cover: item.album?.images?.[0]?.url || '',
            isPlaying: Boolean(res.data.is_playing),
            progressMs: Number(res.data.progress_ms || 0),
            durationMs: Number(item.duration_ms || 180000),
          });
        }
      } catch {}
    };
    void pollSpotify();
    const timer = setInterval(() => void pollSpotify(), 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [musicSource, spotifyConnected, isExpanded]);

  const slideSwitchGraceRef = useRef<number>(0);

  const selectSlideIndex = useCallback((nextIdx: number) => {
    slideSwitchGraceRef.current = Date.now() + 550;
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setSlideIndex(nextIdx);
  }, []);

  const notchDims = useMemo(() => {
    if (!isExpanded) return { width: 380, height: 38 };
    if (activeSlideId === 'music') return { width: 480, height: 236 };
    if (activeSlideId === 'glance') return { width: 690, height: 236 };
    if (activeSlideId === 'notifications') return { width: 560, height: 236 };
    return { width: 800, height: 236 };
  }, [isExpanded, activeSlideId]);

  // Sync Electron window bounds dynamically per active slide
  useEffect(() => {
    if (isElectronWindow && window.electronAPI?.setTopNotchExpanded) {
      void window.electronAPI.setTopNotchExpanded(isExpanded);
    }
    if (isElectronWindow && isExpanded) {
      void setTopNotchBounds(notchDims.width + 48, notchDims.height + 72);
    }
  }, [isExpanded, isElectronWindow, notchDims]);

  // Peek on/off hover handlers
  const handleMouseEnter = useCallback(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (!isExpanded) {
      setIsExpanded(true);
    }
  }, [isExpanded]);

  const handleMouseLeave = useCallback(() => {
    if (isInputFocused || showPomoPresets || isNotchPinned) return;
    if (Date.now() < slideSwitchGraceRef.current) return;
    if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = setTimeout(() => {
      if (Date.now() < slideSwitchGraceRef.current) return;
      setIsExpanded(false);
      setShowPomoPresets(false);
    }, 320);
  }, [isInputFocused, showPomoPresets, isNotchPinned]);

  // Task Handlers with 2-way broadcast
  const saveTasks = (newTasks: NotchTask[]) => {
    setTasks(newTasks);
    broadcastTasksUpdate(newTasks);
  };

  const toggleTask = (id: string) => {
    playHapticSound('click');
    const updated = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    saveTasks(updated);
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskInput.trim();
    if (!title) return;
    playHapticSound('launch');
    const newTask: NotchTask = {
      id: `task-${Date.now()}`,
      title,
      completed: false,
      priority: 'med',
      createdAt: Date.now(),
    };
    saveTasks([newTask, ...tasks]);
    setNewTaskInput('');
    setIsAddingTask(false);
  };

  // QuickControls Popover State (Brightness, Caffeine, Bluetooth, Power)
  const [showQuickControls, setShowQuickControls] = useState(false);
  const [qcBrightness, setQcBrightness] = useState<number>(80);
  const [qcCaffeine, setQcCaffeine] = useState(false);

  useEffect(() => {
    if (!showQuickControls || !isElectronWindow) return;
    void quickControlsGet().then((res) => {
      if (typeof res.brightness === 'number') setQcBrightness(res.brightness);
      setQcCaffeine(Boolean(res.caffeine));
    });
  }, [showQuickControls, isElectronWindow]);

  // Everything Searchbar in Expanded Header
  const [everythingQuery, setEverythingQuery] = useState('');
  const [everythingResults, setEverythingResults] = useState<EverythingSearchItem[]>([]);
  const [everythingLoading, setEverythingLoading] = useState(false);
  const [everythingFocused, setEverythingFocused] = useState(false);

  useEffect(() => {
    const q = everythingQuery.trim();
    if (!q) {
      setEverythingResults([]);
      setEverythingLoading(false);
      return;
    }
    let cancelled = false;
    setEverythingLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchEverything({ query: q, filter: 'all', maxResults: 10 });
        if (!cancelled) {
          setEverythingResults(Array.isArray(res?.items) ? res.items : []);
        }
      } catch {
        if (!cancelled) setEverythingResults([]);
      } finally {
        if (!cancelled) setEverythingLoading(false);
      }
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [everythingQuery]);

  // Cue Submit (supports single/multiple https:// links + text)
  const handleCaptureSubmit = () => {
    const raw = captureInput.trim();
    if (!raw) return;
    playHapticSound('launch');

    const urlMatches = raw.match(/https?:\/\/[^\s<>"')\]]+/gi) || [];
    const uniqueUrls = Array.from(new Set(urlMatches.map((u) => u.replace(/[.,;!?]+$/, ''))));
    const singleUrlFallback =
      uniqueUrls.length === 0 &&
      (/^www\./i.test(raw) || /^[a-z0-9-]+(\.[a-z0-9-]+)+\/?\S*$/i.test(raw));

    const resolvedUrls = singleUrlFallback ? [raw] : uniqueUrls;
    const links: QuickCaptureLink[] = resolvedUrls.map((u) => {
      const meta = extractUrlMetadata(u);
      return {
        url: meta.url || u,
        title: meta.title || meta.domain || u,
        domain: meta.domain || '',
        logoUrl: meta.logoUrl,
      };
    });

    const targetId = editingCueId || `cap-${Date.now()}`;
    const newItem: QuickCaptureItem =
      links.length > 0
        ? {
            id: targetId,
            type: 'link',
            text: raw,
            url: links[0].url,
            title: links[0].title,
            domain: links[0].domain,
            logoUrl: links[0].logoUrl,
            links,
            createdAt: Date.now(),
          }
        : {
            id: targetId,
            type: 'text',
            text: raw,
            createdAt: Date.now(),
          };

    const updated = editingCueId
      ? captureItems.map((item) => (item.id === editingCueId ? newItem : item))
      : [newItem, ...captureItems];
    setCaptureItems(updated);
    try {
      localStorage.setItem(CAPTURE_STORAGE_KEY, JSON.stringify(updated));
    } catch {}
    setCaptureInput('');
    setEditingCueId(null);
    setActiveCueId(newItem.id);
    setCueMode('previewing');
  };

  const handleDeleteCapture = (id: string) => {
    playHapticSound('click');
    const updated = captureItems.filter((c) => c.id !== id);
    setCaptureItems(updated);
    try {
      localStorage.setItem(CAPTURE_STORAGE_KEY, JSON.stringify(updated));
    } catch {}
    if (updated.length === 0) {
      setActiveCueId(null);
      setEditingCueId(null);
      setCueMode('editing');
    } else if (activeCueId === id) {
      setActiveCueId(updated[0].id);
    }
  };

  // Helper to load shortcuts if not passed
  const allShortcuts = useMemo(() => {
    if (shortcuts && shortcuts.length > 0) return shortcuts;
    try {
      const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  }, [shortcuts]);

  // 4 Cards derived with PINNED items placed first
  const favApps = useMemo(() => {
    const apps = allShortcuts.filter((s: ShortcutItem) => s.category === 'apps');
    const pinned = apps.filter((s: ShortcutItem) => s.isPinned || (s as any).isFavorite);
    const unpinned = apps.filter((s: ShortcutItem) => !s.isPinned && !(s as any).isFavorite);
    return [...pinned, ...unpinned].slice(0, 4);
  }, [allShortcuts]);

  const favWebsites = useMemo(() => {
    const web = allShortcuts.filter((s: ShortcutItem) => s.category === 'websites');
    const pinned = web.filter((s: ShortcutItem) => s.isPinned || (s as any).isFavorite);
    const unpinned = web.filter((s: ShortcutItem) => !s.isPinned && !(s as any).isFavorite);
    return [...pinned, ...unpinned].slice(0, 4);
  }, [allShortcuts]);

  const favFolders = useMemo(() => {
    const files = allShortcuts.filter((s: ShortcutItem) => s.category === 'files');
    const pinned = files.filter((s: ShortcutItem) => s.isPinned || (s as any).isFavorite);
    const unpinned = files.filter((s: ShortcutItem) => !s.isPinned && !(s as any).isFavorite);
    const defaults: ShortcutItem[] = [
      { id: 'f-1', title: 'Downloads', category: 'files', target: '~/Downloads', tags: [], launchCount: 0 },
      { id: 'f-2', title: 'Documents', category: 'files', target: '~/Documents', tags: [], launchCount: 0 },
      { id: 'f-3', title: 'Pictures', category: 'files', target: '~/Pictures', tags: [], launchCount: 0 },
      { id: 'f-4', title: 'Desktop', category: 'files', target: '~/Desktop', tags: [], launchCount: 0 },
    ];
    return [...pinned, ...unpinned, ...defaults].slice(0, 4);
  }, [allShortcuts]);

  const favExtensions = useMemo(() => [
    { id: 'mooddrop' as const, title: 'MoodDrop', icon: Palette, color: 'text-rose-400' },
    { id: 'imageconverter' as const, title: 'Image Conv', icon: ImageIcon, color: 'text-sky-400' },
    { id: 'pdfconverter' as const, title: 'PDF Conv', icon: FileText, color: 'text-amber-400' },
    { id: 'screenshot' as const, title: 'Studio', icon: Camera, color: 'text-emerald-400' },
  ], []);

  // Demo fallback items for clipboard (WITHOUT labels)
  const demoClipboardItems = useMemo(() => [
    {
      id: 'demo-img-1',
      kind: 'image',
      copyCount: 3,
      timeAgo: 'just now',
      imageDataUrl: null,
    },
    {
      id: 'demo-txt-1',
      kind: 'text',
      preview: 'A perfect real-world com\n\n### The Scenario: Shared\n\nImagine a popular concer',
      lines: ['A perfect real-world com', '### The Scenario: Shared', 'Imagine a popular concer'],
      copyCount: 1,
      timeAgo: '21h ago',
    },
    {
      id: 'demo-txt-2',
      kind: 'text',
      preview: 'A **race condition** is\n\n### The Mechanism of Fai\n\nIn operat',
      lines: ['A **race condition** is', '### The Mechanism of Fai', 'In operat'],
      copyCount: 1,
      timeAgo: '21h ago',
    },
    {
      id: 'demo-txt-3',
      kind: 'text',
      preview: 'The **race condition** d\n\n### The Real-Life Analog\n\n1. **The Setup:** You a',
      lines: ['The **race condition** d', '### The Real-Life Analog', '1. **The Setup:** You a'],
      copyCount: 1,
      timeAgo: '21h ago',
    },
    {
      id: 'demo-txt-4',
      kind: 'text',
      preview: 'Case 2 (13:53\n\n### The Probl',
      lines: ['Case 2 (13:53', '### The Probl'],
      copyCount: 1,
      timeAgo: '21h ago',
    },
  ], []);

  // Filter clipboard items
  const displayClipboardItems = useMemo(() => {
    let list = clipboardItems.length > 0 ? clipboardItems : demoClipboardItems;
    if (clipboardItems.length > 0 && clipboardItems.length < 4) {
      list = [...clipboardItems, ...demoClipboardItems.slice(clipboardItems.length)];
    }

    return list.filter((item) => {
      if (clipboardFilter !== 'all') {
        if (clipboardFilter === 'files' && item.kind !== 'files') return false;
        if (clipboardFilter === 'image' && item.kind !== 'image') return false;
        if (clipboardFilter === 'link' && item.kind !== 'link') return false;
        if (clipboardFilter === 'text' && item.kind !== 'text' && item.kind !== 'code') return false;
      }
      if (clipboardSearch.trim()) {
        const query = clipboardSearch.toLowerCase();
        const text = (item.text || item.preview || '').toLowerCase();
        return text.includes(query);
      }
      return true;
    });
  }, [clipboardItems, demoClipboardItems, clipboardFilter, clipboardSearch]);

  // Pomodoro display
  const pomoMin = Math.floor(sharedPomo.secondsLeft / 60);
  const pomoSec = sharedPomo.secondsLeft % 60;
  const pomoDisplay = `${pomoMin.toString().padStart(2, '0')}:${pomoSec.toString().padStart(2, '0')}`;

  const timeFormatted = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dayName = currentTime.toLocaleDateString([], { weekday: 'short' });
  const dateFormatted = currentTime.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const pendingTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isInputFocused) return;
    if (e.key === 'ArrowRight' && slideIndex < activeSlides.length - 1) {
      setSlideIndex((prev) => prev + 1);
    } else if (e.key === 'ArrowLeft' && slideIndex > 0) {
      setSlideIndex((prev) => prev - 1);
    }
  };

  // Render individual slide component by ID
  const renderSlideContent = (slideId: string) => {
    switch (slideId) {
      case 'glance': {
        const todayKey = toDateKey(currentTime);
        const year = currentTime.getFullYear();
        const month = currentTime.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const firstDayOfWeek = new Date(year, month, 1).getDay();
        const startOfYear = new Date(year, 0, 1);
        const weekNum = Math.ceil(((currentTime.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7);
        const monthShort = currentTime.toLocaleDateString([], { month: 'short' }).toUpperCase();
        const todayDayNum = currentTime.getDate();

        const todayEvents = notchCalEvents
          .filter((ev) => ev.start.startsWith(todayKey))
          .slice(0, 3);

        const eventColors = [
          { bg: 'bg-indigo-500/18 border-indigo-400/30', text: 'text-indigo-200', sub: 'text-indigo-300/80' },
          { bg: 'bg-amber-500/18 border-amber-400/30', text: 'text-amber-200', sub: 'text-amber-300/80' },
          { bg: 'bg-emerald-500/18 border-emerald-400/30', text: 'text-emerald-200', sub: 'text-emerald-300/80' },
        ];

        const rulerMinutes = [10, 15, 20, 25, 30, 35, 45, 60];

        return (
          /* ============================================================ */
          /* SLIDE: HOME & FOCUS (CALENDAR + MINI MONTH + FOCUS DIAL)     */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex items-stretch justify-between px-3 py-1 gap-3">
            {/* Left Card: Calendar Agenda + Mini Month */}
            <div className="flex-1 min-w-0 rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] p-2.5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 pb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-bold text-rose-400 tracking-wide">
                    {dayName.toUpperCase()}
                  </span>
                  <span className="text-[11px] font-bold text-white">{todayDayNum}</span>
                  <span className="text-[10px] font-mono text-rose-400/80">W{weekNum}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenExtension?.('calendar');
                      void window.electronAPI?.setWindowPresentation?.('center', 'calendar');
                    }}
                    className="w-4 h-4 rounded-full bg-white/[0.08] hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    title="Open Calendar"
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                  {upcomingMeeting?.joinUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        void launchShortcut({
                          id: `meet-${upcomingMeeting.id}`,
                          title: upcomingMeeting.title,
                          category: 'websites',
                          target: upcomingMeeting.joinUrl!,
                          tags: [],
                          launchCount: 0,
                        });
                      }}
                      className="px-2 py-0.5 rounded-full bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold flex items-center gap-1 cursor-pointer animate-pulse"
                      title={`Join ${upcomingMeeting.title}`}
                    >
                      <Video className="w-2.5 h-2.5" />
                      <span>Join</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenExtension?.('meetings');
                        void window.electronAPI?.setWindowPresentation?.('center', 'meetings');
                      }}
                      className="w-4 h-4 rounded-full bg-white/[0.06] hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      title="Meeting & Call Radar"
                    >
                      <Video className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
                <span className="text-[10px] font-bold text-rose-400 tracking-wider">{monthShort}</span>
              </div>

              <div className="flex items-stretch gap-2.5 flex-1 min-h-0">
                {/* Agenda Events / Tasks */}
                <div className="flex-1 min-w-0 flex flex-col justify-center gap-1 overflow-hidden">
                  {todayEvents.length > 0 ? (
                    todayEvents.map((ev, idx) => {
                      const style = eventColors[idx % eventColors.length];
                      const timeStr = ev.start.includes('T')
                        ? new Date(ev.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'All day';
                      return (
                        <div
                          key={ev.id}
                          onClick={() => {
                            if (ev.joinUrl) {
                              void launchShortcut({
                                id: `ev-${ev.id}`,
                                title: ev.title,
                                category: 'websites',
                                target: ev.joinUrl,
                                tags: [],
                                launchCount: 0,
                              });
                            } else {
                              onOpenExtension?.('calendar');
                              void window.electronAPI?.setWindowPresentation?.('center', 'calendar');
                            }
                          }}
                          className={`px-2 py-1 rounded-lg border ${style.bg} cursor-pointer hover:brightness-110 transition-all`}
                        >
                          <div className={`text-[10px] font-semibold truncate ${style.text}`}>{ev.title}</div>
                          <div className={`text-[8.5px] font-mono ${style.sub}`}>{timeStr}</div>
                        </div>
                      );
                    })
                  ) : pendingTasks.length > 0 ? (
                    pendingTasks.slice(0, 3).map((task, idx) => {
                      const style = eventColors[idx % eventColors.length];
                      return (
                        <div
                          key={task.id}
                          onClick={() => toggleTask(task.id)}
                          className={`px-2 py-1 rounded-lg border ${style.bg} flex items-center gap-1.5 cursor-pointer`}
                        >
                          <div className="w-2.5 h-2.5 rounded-full border border-amber-400/80 shrink-0" />
                          <span className={`text-[10px] font-medium truncate ${style.text}`}>{task.title}</span>
                        </div>
                      );
                    })
                  ) : (
                    <div
                      onClick={() => {
                        onOpenExtension?.('calendar');
                        void window.electronAPI?.setWindowPresentation?.('center', 'calendar');
                      }}
                      className="px-2.5 py-2 rounded-lg border border-white/[0.06] bg-white/[0.02] text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Clear schedule today • Connect Google Calendar ↗
                    </div>
                  )}
                </div>

                {/* Mini Month Calendar */}
                <div className="w-[138px] shrink-0 flex flex-col justify-center">
                  <div className="grid grid-cols-7 gap-y-0.5 text-center text-[8px] font-semibold text-zinc-500 mb-0.5">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                      <span key={i}>{d}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-y-0.5 text-center text-[8.5px] font-mono">
                    {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                      <span key={`empty-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const d = idx + 1;
                      const isToday = d === todayDayNum;
                      return (
                        <span
                          key={d}
                          className={`w-4 h-4 mx-auto flex items-center justify-center rounded-full ${
                            isToday
                              ? 'bg-rose-500 text-white font-bold shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                              : 'text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          {d}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Card: Focus & Break Ruler Timer */}
            <div className="w-[248px] shrink-0 rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] p-2.5 flex flex-col justify-between">
              <div className="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => sharedPomo.switchMode('focus')}
                  className={`px-3 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-all ${
                    sharedPomo.mode === 'focus'
                      ? 'bg-amber-500/30 text-amber-300 border border-amber-500/40'
                      : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                  }`}
                >
                  Focus
                </button>
                <button
                  type="button"
                  onClick={() => sharedPomo.switchMode('break')}
                  className={`px-3 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-all ${
                    sharedPomo.mode === 'break'
                      ? 'bg-emerald-500/30 text-emerald-300 border border-emerald-500/40'
                      : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                  }`}
                >
                  Break
                </button>
              </div>

              {/* Interactive Ruler Dial */}
              <div className="flex flex-col items-center gap-1 my-1">
                <div className="flex items-end justify-between w-full px-1">
                  {rulerMinutes.map((mins) => {
                    const isSelected = sharedPomo.focusMinutes === mins;
                    return (
                      <button
                        key={`ruler-${mins}`}
                        type="button"
                        onClick={() => sharedPomo.setCustomMinutes(mins)}
                        className="flex flex-col items-center gap-1 group cursor-pointer"
                        title={`Set ${mins} minutes`}
                      >
                        <span
                          className={`text-[9px] font-mono ${
                            isSelected ? 'text-white font-bold' : 'text-amber-500/70 group-hover:text-amber-300'
                          }`}
                        >
                          {mins}
                        </span>
                        <span
                          className={`w-[2px] rounded-full transition-all ${
                            isSelected ? 'h-4 bg-white' : 'h-2.5 bg-amber-500/45 group-hover:bg-amber-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="w-0 h-0 border-l-[4px] border-r-[4px] border-b-[5px] border-l-transparent border-r-transparent border-b-amber-400" />
              </div>

              {/* Bottom Controls + Readout */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={sharedPomo.toggleRunning}
                    className="w-7 h-7 rounded-full bg-amber-500/25 hover:bg-amber-500/40 border border-amber-500/40 text-amber-300 flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                    title={sharedPomo.isRunning ? 'Pause' : 'Start Focus'}
                  >
                    {sharedPomo.isRunning ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  </button>
                  <button
                    type="button"
                    onClick={sharedPomo.resetTimer}
                    className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    title="Reset Timer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
                <span className="font-mono font-bold text-amber-400 text-xl tracking-wider">
                  {pomoDisplay}
                </span>
              </div>
            </div>
          </div>
        );
      }

      case 'music': {
        const useSpotify = musicSource === 'spotify' && spotifyConnected && spotifyPlayingState;
        const mTitle = useSpotify ? spotifyPlayingState.title : effectiveTrackTitle;
        const mArtist = useSpotify ? spotifyPlayingState.artist : effectiveTrackArtist;
        const mCover = useSpotify ? spotifyPlayingState.cover : effectiveTrackCover;
        const mPlaying = useSpotify ? spotifyPlayingState.isPlaying : effectivePlaying;
        const progressPct = useSpotify
          ? Math.min(100, Math.round((spotifyPlayingState.progressMs / Math.max(1, spotifyPlayingState.durationMs)) * 100))
          : mPlaying
            ? 38
            : 20;
        const formatMs = (ms: number) => {
          const s = Math.max(0, Math.floor(ms / 1000));
          return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
        };
        const elapsedLabel = useSpotify ? formatMs(spotifyPlayingState.progressMs) : mPlaying ? '1:02' : '0:00';
        const remainLabel = useSpotify
          ? `-${formatMs(spotifyPlayingState.durationMs - spotifyPlayingState.progressMs)}`
          : '-2:21';

        const handleMusicControl = async (action: 'previous' | 'playpause' | 'next') => {
          if (musicSource === 'spotify' && spotifyConnected) {
            if (action === 'playpause') {
              await spotifyFetch(mPlaying ? '/me/player/pause' : '/me/player/play', 'PUT');
            } else if (action === 'next') {
              await spotifyFetch('/me/player/next', 'POST');
            } else {
              await spotifyFetch('/me/player/previous', 'POST');
            }
            return;
          }
          await handleMediaAction(action);
        };

        return (
          /* ============================================================ */
          /* SLIDE: DEDICATED MUSIC NOTCH (SPOTIFY / YT MUSIC / SMTC)     */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex flex-col justify-between px-5 py-2">
            <style>{`
              @keyframes qaEqBar {
                0%, 100% { transform: scaleY(0.35); }
                50% { transform: scaleY(1); }
              }
            `}</style>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-white/15 shrink-0 bg-gradient-to-br from-indigo-950 via-purple-900 to-rose-950 flex items-center justify-center shadow-lg">
                  <Music className="w-6 h-6 text-amber-300/80" />
                  {mCover ? (
                    <img
                      src={mCover}
                      alt="Cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="absolute inset-0 w-full h-full object-cover z-10"
                    />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-white truncate max-w-[230px]">{mTitle}</span>
                    <span className="px-1 py-0.2 rounded bg-white/15 text-[9px] font-bold text-zinc-200 uppercase">
                      {musicSource === 'spotify' ? 'S' : musicSource === 'ytmusic' ? 'YT' : 'L'}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5">{mArtist}</div>
                </div>
              </div>

              {/* Animated Multi-Color Equalizer Bars */}
              <div className="flex items-end gap-[3px] h-5 shrink-0">
                {['bg-amber-400', 'bg-rose-400', 'bg-purple-400', 'bg-sky-400', 'bg-cyan-300'].map((barCls, i) => (
                  <span
                    key={i}
                    className={`w-[2.5px] rounded-full origin-bottom ${barCls}`}
                    style={{
                      height: '18px',
                      animation: mPlaying ? `qaEqBar ${0.65 + i * 0.14}s ease-in-out infinite` : 'none',
                      transform: mPlaying ? undefined : 'scaleY(0.35)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Progress Bar */}
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-mono text-zinc-400 w-8">{elapsedLabel}</span>
              <div className="flex-1 h-1.5 rounded-full bg-white/[0.12] overflow-hidden">
                <div
                  className="h-full rounded-full bg-white/75 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-zinc-400 w-9 text-right">{remainLabel}</span>
            </div>

            {/* Bottom Transport & Service Switcher */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => {
                  const order: Array<'system' | 'ytmusic' | 'spotify'> = ['system', 'ytmusic', 'spotify'];
                  const next = order[(order.indexOf(musicSource) + 1) % order.length];
                  setMusicSource(next);
                  playHapticSound('click');
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white text-[10px] font-medium cursor-pointer transition-colors"
                title="Switch Music Source (System / YouTube Music / Spotify)"
              >
                <ListMusic className="w-3.5 h-3.5" />
                <span>{musicSource === 'spotify' ? 'Spotify' : musicSource === 'ytmusic' ? 'YT Music' : 'System'}</span>
              </button>

              <div className="flex items-center gap-5 text-white">
                <button
                  type="button"
                  onClick={() => void handleMusicControl('previous')}
                  className="hover:text-amber-300 hover:scale-110 active:scale-95 transition-all cursor-pointer"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleMusicControl('playpause')}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer"
                >
                  {mPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleMusicControl('next')}
                  className="hover:text-amber-300 hover:scale-110 active:scale-95 transition-all cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onOpenExtension?.('music');
                  void window.electronAPI?.setWindowPresentation?.('center', 'music');
                }}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white cursor-pointer transition-colors"
                title="Open Music Player Extension"
              >
                <Laptop className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      }

      case 'notifications': {
        return (
          /* ============================================================ */
          /* SLIDE: LIVE NOTIFICATIONS (SLIDING RIGHT-TO-LEFT TICKER)     */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex flex-col justify-between px-4 py-1.5 gap-2">
            <style>{`
              @keyframes qaNotchMarquee {
                0% { transform: translateX(40%); }
                100% { transform: translateX(-100%); }
              }
            `}</style>

            {notchNotifications.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-1.5 text-zinc-500">
                <Bell className="w-5 h-5 opacity-40" />
                <span className="text-xs font-medium text-zinc-400">No notifications</span>
              </div>
            ) : (
              <>
                {/* Sliding Right-to-Left Marquee Banner */}
                <div className="w-full overflow-hidden rounded-xl bg-white/[0.05] border border-white/[0.1] px-3 py-1.5 flex items-center gap-2">
                  <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                  <div className="flex-1 overflow-hidden whitespace-nowrap">
                    <div
                      className="inline-block text-[11px] font-medium text-zinc-100"
                      style={{ animation: 'qaNotchMarquee 16s linear infinite' }}
                    >
                      {notchNotifications.slice(0, 5).map((n) => `[${n.source}] ${n.title}`).join('   •   ')}
                    </div>
                  </div>
                </div>

                {/* Latest Activity Items */}
                <div className="flex-1 space-y-1 overflow-y-auto custom-scrollbar pr-1">
                  {notchNotifications.slice(0, 4).map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-white/[0.03] border border-white/[0.06]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold shrink-0">
                          {n.source}
                        </span>
                        <span className="text-[11px] text-zinc-200 truncate">{n.title}</span>
                      </div>
                      <span className="text-[9px] font-mono text-zinc-500 shrink-0">
                        {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      }

      case 'favorites': {
        if (activeFavTray) {
          const trayMeta = favExtensions.find((e) => e.id === activeFavTray)!;
          const TrayIcon = trayMeta.icon;

          const addMoodEntry = (type: 'image' | 'color' | 'note', value: string, label: string) => {
            const nextItem = {
              id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              type,
              value,
              label,
              tag: type === 'color' ? 'colors' : type === 'image' ? 'ui' : 'refs',
              createdAt: Date.now(),
            };
            syncMoodItems([nextItem, ...moodItems]);
            playHapticSound('drop');
          };

          const handleMoodSubmit = (raw: string) => {
            const trimmed = raw.trim();
            if (!trimmed) return;
            if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
              addMoodEntry('color', trimmed.toUpperCase(), trimmed.toUpperCase());
            } else if (/^https?:\/\/.+\.(png|jpe?g|gif|webp|svg)/i.test(trimmed) || trimmed.startsWith('data:image/')) {
              addMoodEntry('image', trimmed, 'Dropped Image');
            } else {
              addMoodEntry('note', trimmed, trimmed.slice(0, 26));
            }
            setMoodInput('');
          };

          return (
            <div className="w-full shrink-0 h-full flex flex-col justify-between px-3 py-1 gap-1.5">
              {/* Shared FileShelf-Style Tray Header */}
              <div className="flex items-center justify-between gap-2 px-1 pb-1 border-b border-white/[0.06] shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('click');
                      setActiveFavTray(null);
                      setShowShotWindowPicker(false);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-3 h-3" />
                    <span>Back</span>
                  </button>
                  <TrayIcon className={`w-3.5 h-3.5 ${trayMeta.color} shrink-0`} />
                  <span className="text-xs font-bold text-white shrink-0">{trayMeta.title}</span>

                  {activeFavTray === 'mooddrop' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleMoodSubmit(moodInput);
                      }}
                      className="flex items-center gap-1 ml-1"
                    >
                      <input
                        type="text"
                        value={moodInput}
                        onChange={(e) => setMoodInput(e.target.value)}
                        onFocus={() => setIsInputFocused(true)}
                        onBlur={() => setIsInputFocused(false)}
                        placeholder="#hex, image URL, or note..."
                        className="w-40 px-2.5 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] text-white placeholder-zinc-500 outline-none focus:border-white/25"
                      />
                    </form>
                  )}

                  {activeFavTray === 'imageconverter' && imgStatus && (
                    <span className="text-[10px] font-mono text-emerald-400 truncate max-w-[200px]">
                      {imgStatus}
                    </span>
                  )}

                  {activeFavTray === 'pdfconverter' && pdfStatus && (
                    <span className="text-[10px] font-mono text-emerald-400 truncate max-w-[200px]">
                      {pdfStatus}
                    </span>
                  )}
                </div>

                {/* Right Controls per Extension */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeFavTray === 'mooddrop' && (
                    <>
                      <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer">
                        <FilePlus className="w-3 h-3" />
                        <span>Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            const fl = e.target.files;
                            if (!fl) return;
                            Array.from(fl).forEach((f) => {
                              const r = new FileReader();
                              r.onload = (ev) => {
                                const d = ev.target?.result as string;
                                if (d) addMoodEntry('image', d, f.name.replace(/\.[^.]+$/, ''));
                              };
                              r.readAsDataURL(f);
                            });
                          }}
                        />
                      </label>
                      {moodItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => syncMoodItems([])}
                          className="px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-rose-500/20 border border-white/[0.08] text-[10px] text-zinc-400 hover:text-rose-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </>
                  )}

                  {activeFavTray === 'imageconverter' && (
                    <>
                      <select
                        value={imgFormat}
                        onChange={(e) => setImgFormat(e.target.value as ImageFormat)}
                        className="px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] font-mono text-zinc-200 outline-none cursor-pointer"
                        title="Output Format"
                      >
                        <option value="webp">WebP</option>
                        <option value="png">PNG</option>
                        <option value="jpeg">JPG</option>
                        <option value="avif">AVIF</option>
                        <option value="tiff">TIFF</option>
                      </select>
                      <select
                        value={imgQuality}
                        onChange={(e) => setImgQuality(Number(e.target.value))}
                        className="px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] font-mono text-zinc-200 outline-none cursor-pointer"
                        title="Quality"
                      >
                        <option value={95}>95%</option>
                        <option value={85}>85%</option>
                        <option value={75}>75%</option>
                        <option value={60}>60%</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          playHapticSound('click');
                          const picked = await pickSystemFile();
                          if (!picked.canceled && picked.filePaths.length > 0) {
                            const added = picked.filePaths.map((p) => ({
                              path: p,
                              name: p.split(/[\\/]/).pop() || p,
                            }));
                            setImgQueue((prev) => [...added, ...prev]);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <FilePlus className="w-3 h-3" />
                        <span>File</span>
                      </button>
                      {imgQueue.length > 0 && (
                        <button
                          type="button"
                          disabled={imgBusy}
                          onClick={async () => {
                            setImgBusy(true);
                            setImgStatus('Converting...');
                            try {
                              const res = await convertImagesBatch({
                                filePaths: imgQueue.map((q) => q.path),
                                targetFormat: imgFormat,
                                quality: imgQuality,
                              });
                              const okCount = res.filter((r) => r.success).length;
                              setImgQueue((prev) =>
                                prev.map((q) => {
                                  const match = res.find((r) => r.sourcePath === q.path);
                                  return match?.outputPath ? { ...q, outPath: match.outputPath } : q;
                                })
                              );
                              setImgStatus(`Converted ${okCount}/${imgQueue.length}`);
                              playHapticSound('launch');
                            } catch {
                              setImgStatus('Failed');
                            } finally {
                              setImgBusy(false);
                            }
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-sky-400 hover:bg-sky-300 text-black text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {imgBusy ? '...' : 'Convert'}
                        </button>
                      )}
                    </>
                  )}

                  {activeFavTray === 'pdfconverter' && (
                    <>
                      <select
                        value={pdfMode}
                        onChange={(e) => setPdfMode(e.target.value as 'merge' | 'img2pdf' | 'rotate')}
                        className="px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] font-mono text-zinc-200 outline-none cursor-pointer"
                        title="PDF Mode"
                      >
                        <option value="merge">Merge PDFs</option>
                        <option value="img2pdf">Images → PDF</option>
                        <option value="rotate">Rotate 90°</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          playHapticSound('click');
                          const picked = await pickSystemFile();
                          if (!picked.canceled && picked.filePaths.length > 0) {
                            const added = picked.filePaths.map((p) => ({
                              id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              path: p,
                              name: p.split(/[\\/]/).pop() || p,
                              ext: p.split('.').pop()?.toLowerCase() || '',
                            }));
                            setPdfQueue((prev) => [...prev, ...added]);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <FilePlus className="w-3 h-3" />
                        <span>File</span>
                      </button>
                      {pdfQueue.length > 0 && (
                        <button
                          type="button"
                          disabled={pdfBusy}
                          onClick={async () => {
                            setPdfBusy(true);
                            setPdfStatus('Processing...');
                            try {
                              if (pdfMode === 'merge') {
                                const merged = await PDFDocument.create();
                                for (const item of pdfQueue) {
                                  const bytes = await readBinaryFile(item.path);
                                  if (!bytes) continue;
                                  const doc = await PDFDocument.load(bytes);
                                  const pages = await merged.copyPages(doc, doc.getPageIndices());
                                  pages.forEach((p) => merged.addPage(p));
                                }
                                const outBytes = await merged.save();
                                const saved = await saveBinaryFile('merged-quickapps.pdf', outBytes, pdfQueue[0].path);
                                if (saved.success && saved.outputPath) {
                                  setPdfOutPath(saved.outputPath);
                                  setPdfStatus('Merged PDF saved');
                                }
                              } else if (pdfMode === 'rotate') {
                                const bytes = await readBinaryFile(pdfQueue[0].path);
                                if (bytes) {
                                  const doc = await PDFDocument.load(bytes);
                                  doc.getPages().forEach((pg) => {
                                    const cur = pg.getRotation().angle;
                                    pg.setRotation(degrees((cur + 90) % 360));
                                  });
                                  const outBytes = await doc.save();
                                  const saved = await saveBinaryFile('rotated-quickapps.pdf', outBytes, pdfQueue[0].path);
                                  if (saved.success && saved.outputPath) {
                                    setPdfOutPath(saved.outputPath);
                                    setPdfStatus('Rotated PDF saved');
                                  }
                                }
                              } else {
                                const doc = await PDFDocument.create();
                                for (const item of pdfQueue) {
                                  const bytes = await readBinaryFile(item.path);
                                  if (!bytes) continue;
                                  const blob = new Blob([bytes as unknown as BlobPart]);
                                  const url = URL.createObjectURL(blob);
                                  const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
                                    const el = new Image();
                                    el.onload = () => resolve(el);
                                    el.onerror = reject;
                                    el.src = url;
                                  });
                                  const c = document.createElement('canvas');
                                  c.width = imgEl.naturalWidth || 800;
                                  c.height = imgEl.naturalHeight || 600;
                                  c.getContext('2d')?.drawImage(imgEl, 0, 0);
                                  URL.revokeObjectURL(url);
                                  const pngBlob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
                                  if (!pngBlob) continue;
                                  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
                                  const embedded = await doc.embedPng(pngBytes);
                                  const page = doc.addPage([embedded.width, embedded.height]);
                                  page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
                                }
                                const outBytes = await doc.save();
                                const saved = await saveBinaryFile('images-quickapps.pdf', outBytes, pdfQueue[0].path);
                                if (saved.success && saved.outputPath) {
                                  setPdfOutPath(saved.outputPath);
                                  setPdfStatus('PDF created');
                                }
                              }
                              playHapticSound('launch');
                            } catch {
                              setPdfStatus('Error — open full');
                            } finally {
                              setPdfBusy(false);
                            }
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-amber-400 hover:bg-amber-300 text-black text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {pdfBusy ? '...' : 'Convert'}
                        </button>
                      )}
                      {pdfOutPath && (
                        <button
                          type="button"
                          onClick={() => void revealInExplorer(pdfOutPath)}
                          className="p-1 rounded-full bg-[#14151a] text-emerald-400 hover:bg-white/10 cursor-pointer"
                          title="Reveal output in Explorer"
                        >
                          <FolderOpen className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}

                  {activeFavTray === 'screenshot' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          playHapticSound('click');
                          const res = await captureDesktopScreen();
                          if (res?.success && res.dataUrl) {
                            pushRecentShot(res.dataUrl, 'Full Screen');
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-black text-[10px] font-semibold cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Screen</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          playHapticSound('click');
                          if (showShotWindowPicker) {
                            setShowShotWindowPicker(false);
                            return;
                          }
                          const list = await listDesktopCaptureSources();
                          setShotWindowSources(list);
                          setShowShotWindowPicker(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <AppWindow className="w-3 h-3" />
                        <span>Window</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      onOpenExtension?.(activeFavTray);
                      void window.electronAPI?.setWindowPresentation?.('center', activeFavTray);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-black text-[10px] font-semibold cursor-pointer hover:bg-zinc-200"
                  >
                    <span>Open Full</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>

              {/* MoodDrop FileShelf-Style Drag & Drop Body */}
              {activeFavTray === 'mooddrop' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsMoodDragOver(true);
                  }}
                  onDragLeave={() => setIsMoodDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsMoodDragOver(false);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      Array.from(e.dataTransfer.files).forEach((f) => {
                        if (f.type.startsWith('image/')) {
                          const r = new FileReader();
                          r.onload = (ev) => {
                            const d = ev.target?.result as string;
                            if (d) addMoodEntry('image', d, f.name.replace(/\.[^.]+$/, ''));
                          };
                          r.readAsDataURL(f);
                        }
                      });
                      return;
                    }
                    const txt = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
                    if (txt) handleMoodSubmit(txt);
                  }}
                  className={`flex-1 rounded-2xl border transition-all flex items-center gap-2 px-2.5 overflow-x-auto custom-scrollbar ${
                    isMoodDragOver
                      ? 'bg-rose-500/10 border-rose-400/60 border-dashed'
                      : 'bg-[#121316] border-white/[0.08]'
                  }`}
                >
                  {moodItems.length === 0 ? (
                    <div className="w-full text-center text-xs text-zinc-400">
                      Drop images, #hex colors, links, or notes here — synced with MoodDrop
                    </div>
                  ) : (
                    moodItems.map((m: any) => (
                      <div
                        key={m.id}
                        className="w-[140px] h-[108px] rounded-xl bg-[#18191e] border border-white/[0.07] p-2 flex flex-col justify-between shrink-0 group relative overflow-hidden"
                      >
                        {m.type === 'image' ? (
                          <img src={m.value} alt={m.label} className="w-full h-16 object-cover rounded-lg" />
                        ) : m.type === 'color' ? (
                          <div style={{ backgroundColor: m.value }} className="w-full h-16 rounded-lg border border-white/10" />
                        ) : (
                          <div className="w-full h-16 rounded-lg bg-[#121316] p-1.5 text-[10px] text-zinc-300 line-clamp-3">
                            {m.value}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-1 pt-1">
                          <span className="text-[10px] font-medium text-zinc-200 truncate">{m.label}</span>
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(m.value);
                                setMoodCopiedId(m.id);
                                setTimeout(() => setMoodCopiedId(''), 1200);
                              }}
                              className="p-0.5 rounded text-zinc-400 hover:text-white cursor-pointer"
                              title="Copy"
                            >
                              {moodCopiedId === m.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => syncMoodItems(moodItems.filter((x: any) => x.id !== m.id))}
                              className="p-0.5 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                              title="Remove"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Image Converter FileShelf-Style Drag & Drop Body */}
              {activeFavTray === 'imageconverter' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsImgDragOver(true);
                  }}
                  onDragLeave={() => setIsImgDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsImgDragOver(false);
                    const files = e.dataTransfer.files;
                    if (!files?.length) return;
                    const added = Array.from(files)
                      .map((f) => {
                        const p = getFilePathFromDrop(f);
                        return p ? { path: p, name: f.name } : null;
                      })
                      .filter(Boolean) as { path: string; name: string }[];
                    if (added.length) setImgQueue((prev) => [...added, ...prev]);
                  }}
                  className={`flex-1 rounded-2xl border transition-all flex items-center gap-2 px-2.5 overflow-x-auto custom-scrollbar ${
                    isImgDragOver
                      ? 'bg-sky-500/10 border-sky-400/60 border-dashed'
                      : 'bg-[#121316] border-white/[0.08]'
                  }`}
                >
                  {imgQueue.length === 0 ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickSystemFile();
                        if (!picked.canceled && picked.filePaths.length) {
                          setImgQueue(picked.filePaths.map((p) => ({ path: p, name: p.split(/[\\/]/).pop() || p })));
                        }
                      }}
                      className="w-full h-full flex flex-col items-center justify-center text-center cursor-pointer"
                    >
                      <span className="text-xs font-medium text-zinc-300">
                        Drop images here or click to pick files ({imgFormat.toUpperCase()} · {imgQuality}%)
                      </span>
                      <span className="text-[10px] text-zinc-500 pt-0.5">
                        Supports PNG, JPG, WebP, AVIF, TIFF
                      </span>
                    </button>
                  ) : (
                    imgQueue.map((item) => (
                      <div
                        key={item.path}
                        className="w-[155px] h-[108px] rounded-xl bg-[#18191e] border border-white/[0.07] p-2.5 flex flex-col justify-between shrink-0 group"
                      >
                        <div className="flex items-center justify-between">
                          <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                            <ImageIcon className="w-4 h-4 text-sky-400" />
                          </div>
                          <div className="flex items-center gap-1">
                            {item.outPath && (
                              <button
                                type="button"
                                onClick={() => void revealInExplorer(item.outPath!)}
                                className="p-1 rounded bg-emerald-500/15 text-emerald-400 cursor-pointer"
                                title="Reveal Converted File"
                              >
                                <FolderOpen className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setImgQueue((prev) => prev.filter((q) => q.path !== item.path))}
                              className="p-1 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-white truncate">{item.name}</div>
                          <div className="text-[9px] font-mono text-zinc-500">
                            {item.outPath ? `Done (${imgFormat.toUpperCase()})` : `→ ${imgFormat.toUpperCase()} · ${imgQuality}%`}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* PDF Converter FileShelf-Style Drag & Drop Body */}
              {activeFavTray === 'pdfconverter' && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsPdfDragOver(true);
                  }}
                  onDragLeave={() => setIsPdfDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsPdfDragOver(false);
                    const files = e.dataTransfer.files;
                    if (!files?.length) return;
                    const added = Array.from(files)
                      .map((f) => {
                        const p = getFilePathFromDrop(f);
                        return p
                          ? {
                              id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              path: p,
                              name: f.name,
                              ext: f.name.split('.').pop()?.toLowerCase() || '',
                            }
                          : null;
                      })
                      .filter(Boolean) as { id: string; path: string; name: string; ext: string }[];
                    if (added.length) setPdfQueue((prev) => [...prev, ...added]);
                  }}
                  className={`flex-1 rounded-2xl border transition-all flex items-center gap-2 px-2.5 overflow-x-auto custom-scrollbar ${
                    isPdfDragOver
                      ? 'bg-amber-500/10 border-amber-400/60 border-dashed'
                      : 'bg-[#121316] border-white/[0.08]'
                  }`}
                >
                  {pdfQueue.length === 0 ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickSystemFile();
                        if (!picked.canceled && picked.filePaths.length) {
                          setPdfQueue(
                            picked.filePaths.map((p) => ({
                              id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                              path: p,
                              name: p.split(/[\\/]/).pop() || p,
                              ext: p.split('.').pop()?.toLowerCase() || '',
                            }))
                          );
                        }
                      }}
                      className="w-full h-full flex flex-col items-center justify-center text-center cursor-pointer"
                    >
                      <span className="text-xs font-medium text-zinc-300">
                        Drop PDFs or images here, or click to pick files
                      </span>
                      <span className="text-[10px] text-zinc-500 pt-0.5">
                        Merge PDFs · Images to PDF · Rotate 90°
                      </span>
                    </button>
                  ) : (
                    pdfQueue.map((item) => (
                      <div
                        key={item.id}
                        className="w-[155px] h-[108px] rounded-xl bg-[#18191e] border border-white/[0.07] p-2.5 flex flex-col justify-between shrink-0"
                      >
                        <div className="flex items-center justify-between">
                          <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
                            <FileText className="w-4 h-4 text-amber-400" />
                          </div>
                          <button
                            type="button"
                            onClick={() => setPdfQueue((prev) => prev.filter((q) => q.id !== item.id))}
                            className="p-1 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-white truncate">{item.name}</div>
                          <div className="text-[9px] font-mono text-zinc-500 uppercase">{item.ext || 'file'}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Screenshot Studio Inline Tray (Screen / Window Picker + Recent Captures) */}
              {activeFavTray === 'screenshot' && (
                <div className="flex-1 rounded-2xl bg-[#121316] border border-white/[0.08] px-2.5 flex items-center gap-2 overflow-x-auto custom-scrollbar">
                  {showShotWindowPicker ? (
                    shotWindowSources.length === 0 ? (
                      <div className="w-full text-center text-xs text-zinc-400">
                        No external windows detected
                      </div>
                    ) : (
                      shotWindowSources.map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => {
                            pushRecentShot(src.dataUrl, src.name);
                            setShowShotWindowPicker(false);
                            playHapticSound('launch');
                          }}
                          className="w-[148px] h-[108px] rounded-xl bg-[#18191e] hover:border-emerald-400/50 border border-white/[0.08] p-1.5 flex flex-col justify-between shrink-0 cursor-pointer text-left"
                        >
                          <img src={src.dataUrl} alt={src.name} className="w-full h-16 object-cover rounded-lg" />
                          <span className="text-[10px] font-medium text-zinc-200 truncate w-full">{src.name}</span>
                        </button>
                      ))
                    )
                  ) : shotRecent.length === 0 ? (
                    <div className="w-full text-center text-xs text-zinc-400">
                      Click Screen or Window above to capture — recent images appear here
                    </div>
                  ) : (
                    shotRecent.map((shot) => (
                      <div
                        key={shot.id}
                        className="w-[155px] h-[108px] rounded-xl bg-[#18191e] border border-white/[0.07] p-1.5 flex flex-col justify-between shrink-0 group"
                      >
                        <img
                          src={shot.dataUrl}
                          alt={shot.title}
                          onClick={() => {
                            onOpenExtension?.('screenshot');
                            void window.electronAPI?.setWindowPresentation?.('center', 'screenshot');
                          }}
                          className="w-full h-16 object-cover rounded-lg cursor-pointer"
                        />
                        <div className="flex items-center justify-between gap-1 px-0.5">
                          <span className="text-[10px] font-medium text-zinc-200 truncate">{shot.title}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = shotRecent.filter((s) => s.id !== shot.id);
                              setShotRecent(next);
                              try {
                                localStorage.setItem('quickapps_notch_recent_shots_v1', JSON.stringify(next));
                              } catch {}
                            }}
                            className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        }

        return (
          /* ============================================================ */
          /* SLIDE: FAVORITES (PINNED FIRST, SUBTLE ICON BG, LIGHT BORDER)*/
          /* ============================================================ */
          <div className="w-full shrink-0 h-full grid grid-cols-4 gap-3 px-3 py-1">
            {/* Card 1: Fav Apps */}
            <div className="h-full rounded-2xl bg-transparent border border-white/[0.08] p-2 flex flex-col justify-between">
              <div className="flex items-center justify-between pb-1 border-b border-white/[0.06]">
                <span className="text-[11px] font-bold text-white flex items-center gap-1">
                  <AppWindow className="w-3 h-3 text-sky-400" />
                  <span>Fav Apps</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1.5 flex-1">
                {favApps.map((item: any) => (
                  <button
                    key={`fa-${item.id}`}
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      onLaunch?.(item);
                    }}
                    className="flex flex-col items-center justify-center p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] cursor-pointer transition-all hover:scale-105 active:scale-95 group"
                    title={item.title}
                  >
                    <CachedLogo
                      logoUrl={item.logoUrl}
                      target={item.target}
                      title={item.title}
                      icon={item.icon}
                      category={item.category}
                      imgClassName="w-5 h-5 rounded-md pointer-events-none"
                    />
                    <span className="text-[9px] font-medium text-zinc-300 group-hover:text-white truncate max-w-[65px] pt-0.5">
                      {item.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Card 2: Fav Websites */}
            <div className="h-full rounded-2xl bg-transparent border border-white/[0.08] p-2 flex flex-col justify-between">
              <div className="flex items-center justify-between pb-1 border-b border-white/[0.06]">
                <span className="text-[11px] font-bold text-white flex items-center gap-1">
                  <Globe className="w-3 h-3 text-amber-400" />
                  <span>Fav Websites</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1.5 flex-1">
                {favWebsites.map((item: any) => (
                  <button
                    key={`fw-${item.id}`}
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      onLaunch?.(item);
                    }}
                    className="flex flex-col items-center justify-center p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] cursor-pointer transition-all hover:scale-105 active:scale-95 group"
                    title={item.title}
                  >
                    <CachedLogo
                      logoUrl={item.logoUrl}
                      target={item.target}
                      title={item.title}
                      icon={item.icon}
                      category={item.category}
                      imgClassName="w-5 h-5 rounded-md pointer-events-none"
                    />
                    <span className="text-[9px] font-medium text-zinc-300 group-hover:text-white truncate max-w-[65px] pt-0.5">
                      {item.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Card 3: Fav Folders */}
            <div className="h-full rounded-2xl bg-transparent border border-white/[0.08] p-2 flex flex-col justify-between">
              <div className="flex items-center justify-between pb-1 border-b border-white/[0.06]">
                <span className="text-[11px] font-bold text-white flex items-center gap-1">
                  <Folder className="w-3 h-3 text-emerald-400" />
                  <span>Fav Folders</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1.5 flex-1">
                {favFolders.map((item: any) => (
                  <button
                    key={`ff-${item.id}`}
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      onLaunch?.(item);
                    }}
                    className="flex flex-col items-center justify-center p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] cursor-pointer transition-all hover:scale-105 active:scale-95 group"
                    title={item.title}
                  >
                    <Folder className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span className="text-[9px] font-medium text-zinc-300 group-hover:text-white truncate max-w-[65px] pt-0.5">
                      {item.title}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Card 4: Fav Extensions */}
            <div className="h-full rounded-2xl bg-transparent border border-white/[0.08] p-2 flex flex-col justify-between">
              <div className="flex items-center justify-between pb-1 border-b border-white/[0.06]">
                <span className="text-[11px] font-bold text-white flex items-center gap-1">
                  <Layers className="w-3 h-3 text-purple-400" />
                  <span>Fav Extensions</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1.5 flex-1">
                {favExtensions.map((ext) => {
                  const Icon = ext.icon;
                  return (
                    <button
                      key={`fe-${ext.id}`}
                      type="button"
                      onClick={() => {
                        playHapticSound('click');
                        setActiveFavTray(ext.id);
                      }}
                      className="flex flex-col items-center justify-center p-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] cursor-pointer transition-all hover:scale-105 active:scale-95 group"
                      title={`Open ${ext.title} Tray`}
                    >
                      <Icon className={`w-5 h-5 ${ext.color}`} />
                      <span className="text-[9px] font-medium text-zinc-200 group-hover:text-white truncate max-w-[65px] pt-0.5">
                        {ext.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      }

      case 'cue': {
        const activeCue =
          captureItems.find((item) => item.id === activeCueId) || captureItems[0] || null;
        return (
          /* ============================================================ */
          /* SLIDE: CUE (2 MODES: EDITING & PREVIEWING, #121316 AESTHETIC)*/
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex flex-col justify-between px-4 py-1.5 gap-1.5">
            {/* Cue Navbar with Flower Icon & Mode Controls */}
            <div className="flex items-center justify-between px-1 pb-1 border-b border-white/[0.06]">
              <div className="flex items-center gap-2 min-w-0">
                <Flower2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="text-xs font-bold text-white tracking-wide">Cue</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] text-zinc-400 font-mono">
                  {captureItems.length}
                </span>
                {captureItems.length > 0 && (
                  <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar max-w-[380px] pl-1">
                    {captureItems.slice(0, 6).map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          playHapticSound('click');
                          setActiveCueId(item.id);
                          setCueMode('previewing');
                          setEditingCueId(null);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] truncate max-w-[95px] cursor-pointer transition-all ${
                          activeCue?.id === item.id && cueMode === 'previewing'
                            ? 'bg-white text-black font-semibold'
                            : 'bg-[#14151a] text-zinc-400 hover:text-white border border-white/[0.06]'
                        }`}
                        title={item.title || item.text}
                      >
                        {item.title || item.text || `Cue #${idx + 1}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setCaptureInput('');
                    setEditingCueId(null);
                    setCueMode('editing');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium cursor-pointer transition-all ${
                    cueMode === 'editing' && !editingCueId
                      ? 'bg-white text-black font-semibold'
                      : 'bg-[#14151a] hover:bg-white/10 text-zinc-300 border border-white/[0.08]'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  <span>New</span>
                </button>
              </div>
            </div>

            {/* Main Body: Editing Textbox vs Previewing Readable Card */}
            {cueMode === 'editing' || !activeCue ? (
              <div className="relative flex-1 rounded-2xl bg-[#121316] border border-white/[0.08] focus-within:border-white/25 p-3 transition-all flex flex-col justify-between overflow-hidden">
                <textarea
                  value={captureInput}
                  onChange={(e) => setCaptureInput(e.target.value)}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleCaptureSubmit();
                    }
                  }}
                  placeholder="Write a quick cue or paste a link..."
                  className="w-full flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none resize-none leading-relaxed pr-20"
                />

                {/* Floating Among Us Lottie Button inside the textbox */}
                <div className="absolute right-2 bottom-0.5 z-20">
                  <AmongUsFloatingButton
                    className="w-20 h-20"
                    onClick={handleCaptureSubmit}
                    title="Click to save Cue"
                  />
                </div>
              </div>
            ) : (
              <div className="relative flex-1 rounded-2xl bg-[#121316] border border-white/[0.08] p-3 flex flex-col justify-between overflow-hidden">
                <div className="flex items-start justify-between gap-3 flex-1 min-h-0">
                  <div className="flex-1 min-w-0 h-full overflow-y-auto custom-scrollbar pr-1 space-y-2">
                    {(() => {
                      const linksList: QuickCaptureLink[] =
                        activeCue.links && activeCue.links.length > 0
                          ? activeCue.links
                          : activeCue.type === 'link' && activeCue.url
                            ? [
                                {
                                  url: activeCue.url,
                                  title: activeCue.title || activeCue.domain || activeCue.url,
                                  domain: activeCue.domain || '',
                                  logoUrl: activeCue.logoUrl,
                                },
                              ]
                            : [];
                      const textWithoutUrls =
                        linksList.length > 0
                          ? activeCue.text.replace(/https?:\/\/[^\s<>"')\]]+/gi, '').trim()
                          : activeCue.text;

                      return (
                        <>
                          {textWithoutUrls && (
                            <div className="text-xs text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
                              {textWithoutUrls}
                            </div>
                          )}
                          {linksList.length > 0 && (
                            <div
                              className={`grid gap-2 ${
                                linksList.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {linksList.map((lnk, lIdx) => (
                                <button
                                  key={`${lnk.url}-${lIdx}`}
                                  type="button"
                                  onClick={() => {
                                    playHapticSound('launch');
                                    window.open(lnk.url, '_blank');
                                  }}
                                  className="flex items-center gap-2 p-2 rounded-xl bg-[#18191e] hover:bg-[#20222a] border border-white/[0.08] text-left cursor-pointer transition-colors min-w-0"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-[#121316] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                                    {lnk.logoUrl ? (
                                      <img src={lnk.logoUrl} alt="" className="w-4 h-4 object-contain" />
                                    ) : (
                                      <Globe className="w-3.5 h-3.5 text-sky-400" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold text-white truncate">
                                      {lnk.title || lnk.domain || lnk.url}
                                    </div>
                                    <div className="text-[9px] text-sky-400 truncate flex items-center gap-1">
                                      <span className="truncate">{lnk.domain || lnk.url}</span>
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {/* Action Buttons: Edit (resets to textbox), Copy, Delete */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        playHapticSound('click');
                        setCaptureInput(activeCue.text);
                        setEditingCueId(activeCue.id);
                        setCueMode('editing');
                      }}
                      className="p-1.5 rounded-lg bg-[#1a1b20] hover:bg-white/15 border border-white/[0.08] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      title="Edit Cue"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playHapticSound('click');
                        navigator.clipboard.writeText(activeCue.text);
                      }}
                      className="p-1.5 rounded-lg bg-[#1a1b20] hover:bg-white/15 border border-white/[0.08] text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      title="Copy Cue"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCapture(activeCue.id)}
                      className="p-1.5 rounded-lg bg-[#1a1b20] hover:bg-rose-500/20 border border-white/[0.08] text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                      title="Delete Cue"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.05] text-[10px] text-zinc-500 font-mono">
                  <span>{activeCue.type === 'link' ? 'Saved Link' : 'Saved Note'}</span>
                  <span>{new Date(activeCue.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'clipboard':
        return (
          /* ============================================================ */
          /* SLIDE: XED CLIPBOARD VAULT (CLEAN CARDS, REAL-TIME SYNC)     */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex flex-col justify-between px-3 py-1 gap-1.5">
            {/* Header Bar */}
            <div className="flex items-center justify-between gap-2 px-1 pb-1 border-b border-white/[0.06] shrink-0">
              <div className="flex items-center gap-2 shrink-0">
                <ClipboardList className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-xs font-bold text-white">Clipboard</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] font-mono text-zinc-400">
                  {displayClipboardItems.length}
                </span>

                <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[#14151a] border border-white/[0.08]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'text', label: 'Text' },
                      { id: 'link', label: 'Links' },
                      { id: 'image', label: 'Images' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setClipboardFilter(f.id)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer transition-colors ${
                        clipboardFilter === f.id
                          ? 'bg-white text-black font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative w-36">
                  <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={clipboardSearch}
                    onChange={(e) => setClipboardSearch(e.target.value)}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => setIsInputFocused(false)}
                    placeholder="Filter..."
                    className="w-full bg-[#14151a] border border-white/[0.08] rounded-full pl-7 pr-2.5 py-0.5 text-[10px] text-white placeholder-zinc-500 outline-none focus:border-white/25"
                  />
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    playHapticSound('click');
                    const updated = await clearClipboardItems();
                    setClipboardItems(updated);
                  }}
                  className="px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-rose-500/20 border border-white/[0.08] text-[10px] text-zinc-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer transition-colors"
                  title="Clear Clipboard History"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('launch');
                    onOpenExtension?.('clipboard');
                    void window.electronAPI?.setWindowPresentation?.('center', 'clipboard');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-black text-[10px] font-semibold cursor-pointer hover:bg-zinc-200"
                  title="Open Full Clipboard"
                >
                  <span>Open Full</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            {/* Clean Xed Clipboard Cards */}
            <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar flex-1 pb-0.5">
              {displayClipboardItems.map((entry: any) => {
                const isImage = entry.kind === 'image';
                const isLink = entry.kind === 'link';
                return (
                  <div
                    key={entry.id}
                    onClick={async () => {
                      playHapticSound('click');
                      await copyClipboardItem(entry.id);
                    }}
                    className="w-[185px] h-[108px] rounded-2xl bg-[#121316] hover:bg-[#181920] border border-white/[0.08] hover:border-white/20 p-2.5 flex flex-col justify-between shrink-0 cursor-pointer transition-all group"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-lg bg-[#1a1b22] border border-white/[0.06] flex items-center justify-center">
                          {isImage ? (
                            <ImageIcon className="w-3 h-3 text-purple-400" />
                          ) : isLink ? (
                            <LinkIcon className="w-3 h-3 text-sky-400" />
                          ) : (
                            <Type className="w-3 h-3 text-zinc-300" />
                          )}
                        </span>
                        {entry.copyCount && entry.copyCount > 1 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-400/15 text-[9px] font-mono text-amber-300 font-bold">
                            ×{entry.copyCount}
                          </span>
                        )}
                      </div>
                      <Copy className="w-3 h-3 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>

                    {isImage ? (
                      <div className="w-full h-12 rounded-lg bg-[#0b0c10] border border-white/[0.06] flex items-center justify-center overflow-hidden">
                        {entry.imageDataUrl ? (
                          <img src={entry.imageDataUrl} alt="Clip" className="max-w-full max-h-full object-contain" />
                        ) : (
                          <Camera className="w-4 h-4 text-zinc-500" />
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-200 leading-snug line-clamp-2 break-words">
                        {entry.text || entry.preview || ''}
                      </div>
                    )}

                    <div className="text-[9px] font-mono text-zinc-500">
                      {entry.timeAgo || 'just now'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'shelf':
        return (
          /* ============================================================ */
          /* SLIDE: PINBOARD FILE SHELF (DRAG & DROP SYNCED WITH PINBOARD)*/
          /* ============================================================ */
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsShelfDragOver(true);
            }}
            onDragLeave={() => setIsShelfDragOver(false)}
            onDrop={handleShelfDrop}
            className="w-full shrink-0 h-full flex flex-col justify-between px-4 py-1.5 gap-1.5"
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between px-1 pb-1 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-xs font-bold text-white tracking-wide">File Shelf</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[10px] text-zinc-400 font-mono">
                  {shelfItems.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    playHapticSound('click');
                    const res = await pickSystemFile();
                    if (!res.canceled && res.filePaths.length > 0) {
                      await addPathsToShelf(res.filePaths);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  <FilePlus className="w-3 h-3" />
                  <span>File</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    playHapticSound('click');
                    const res = await pickSystemFolder();
                    if (!res.canceled && res.filePaths.length > 0) {
                      await addPathsToShelf(res.filePaths);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>Folder</span>
                </button>
                {shelfItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('click');
                      syncShelfItems([]);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] hover:bg-rose-500/20 border border-white/[0.08] text-[10px] text-zinc-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('launch');
                    onOpenExtension?.('pinboard');
                    void window.electronAPI?.setWindowPresentation?.('center', 'pinboard');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-black text-[10px] font-semibold cursor-pointer hover:bg-zinc-200"
                  title="Open Pinboard Extension to move or batch-process shelf items"
                >
                  <span>Pinboard</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            {/* Drop Zone / Items Row */}
            <div
              className={`flex-1 rounded-2xl border transition-all flex items-center gap-2 px-2.5 overflow-x-auto custom-scrollbar ${
                isShelfDragOver
                  ? 'bg-amber-500/10 border-amber-400/60 border-dashed'
                  : 'bg-[#121316] border-white/[0.08]'
              }`}
            >
              {shelfItems.length === 0 ? (
                <div className="w-full flex flex-col items-center justify-center text-center py-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Drop files or folders here to collect them for later
                  </p>
                  <p className="text-[10px] text-zinc-500 pt-0.5">
                    Synced live with your Pinboard extension
                  </p>
                </div>
              ) : (
                shelfItems.map((item) => (
                  <div
                    key={item.path}
                    className="w-[165px] h-[108px] rounded-xl bg-[#18191e] hover:bg-[#1e2027] border border-white/[0.07] p-2.5 flex flex-col justify-between shrink-0 group transition-all"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="w-7 h-7 rounded-lg bg-[#121316] border border-white/[0.06] flex items-center justify-center shrink-0">
                        {item.isDirectory ? (
                          <Folder className="w-4 h-4 text-amber-400" />
                        ) : (
                          <FileText className="w-4 h-4 text-sky-400" />
                        )}
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => {
                            playHapticSound('click');
                            void revealInExplorer(item.path);
                          }}
                          className="p-1 rounded bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white cursor-pointer"
                          title="Reveal in Explorer"
                        >
                          <FolderOpen className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playHapticSound('click');
                            syncShelfItems(shelfItems.filter((s) => s.path !== item.path));
                          }}
                          className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 cursor-pointer"
                          title="Remove from Shelf"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-white truncate" title={item.name}>
                        {item.name}
                      </div>
                      <div className="text-[9px] font-mono text-zinc-500 truncate">
                        {item.isDirectory
                          ? 'Folder'
                          : item.size > 1024 * 1024
                            ? `${(item.size / (1024 * 1024)).toFixed(1)} MB`
                            : item.size > 1024
                              ? `${(item.size / 1024).toFixed(1)} KB`
                              : `${item.size || 0} B`}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );

      case 'habits': {
        const topThree = habits.slice(0, 3);
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const todayKey = toDateKey(now);
        const halfIdx = habitWeekIndex === 0 ? 0 : 1;
        const startDay = halfIdx === 0 ? 1 : 16;
        const endDay = halfIdx === 0 ? 15 : daysInMonth;
        const monthDays = Array.from({ length: endDay - startDay + 1 }, (_, i) => {
          const dayNum = startDay + i;
          const d = new Date(year, month, dayNum);
          const key = toDateKey(d);
          return {
            key,
            label: String(dayNum),
            isToday: key === todayKey,
          };
        });
        const monthLabel = now.toLocaleDateString([], { month: 'short', year: 'numeric' });

        return (
          /* ============================================================ */
          /* SLIDE: QUICKHABITS (MONTH-HALF 15 / 16 DAY COLUMNS)          */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex flex-col justify-between px-3 py-1 gap-1">
            {/* Header: Title + Current Date left, 2 Half-Month Dots right next to Manage */}
            <div className="w-full flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-bold text-white tracking-tight">QuickHabits</span>
                <span className="px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08] text-[9px] font-mono text-zinc-300">
                  {dayName}, {dateFormatted} · {monthLabel}
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {/* 2 Month-Half Selector Dots (1-15 & 16-30/31) justified right next to Manage */}
                <div className="flex items-center gap-1.5" title="Switch Month Half">
                  {[
                    { idx: 0, label: '1-15' },
                    { idx: 1, label: `16-${daysInMonth}` },
                  ].map((half) => {
                    const active = halfIdx === half.idx;
                    return (
                      <button
                        key={`h-${half.idx}`}
                        type="button"
                        onClick={() => {
                          playHapticSound('click');
                          setHabitWeekIndex(half.idx);
                        }}
                        title={`Days ${half.label}`}
                        className="flex flex-col items-center gap-0.5 cursor-pointer group"
                      >
                        <span
                          className={`text-[8px] font-mono leading-none transition-colors ${
                            active
                              ? 'text-amber-400 font-bold'
                              : 'text-zinc-500 group-hover:text-zinc-300'
                          }`}
                        >
                          {half.label}
                        </span>
                        <span
                          className={`h-1.5 rounded-full transition-all duration-200 ${
                            active
                              ? 'w-5 bg-amber-400'
                              : 'w-1.5 bg-zinc-600 group-hover:bg-zinc-400'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('launch');
                    setIsExpanded(false);
                    void setTopNotchAlwaysOnTop(false);
                    onOpenExtension?.('quickhabits');
                    void window.electronAPI?.setWindowPresentation?.('center', 'quickhabits');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.08] text-[10px] font-medium text-zinc-200 cursor-pointer"
                >
                  <span>Manage</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            {topThree.length === 0 ? (
              <div className="w-full flex-1 rounded-2xl bg-[#121316] border border-white/[0.08] flex items-center justify-center text-xs text-zinc-400">
                No habits yet — click Manage to add habits
              </div>
            ) : (
              <div className="w-full flex-1 flex flex-col justify-between min-h-0">
                {/* Day Number Column Headers (1-15 or 16-30/31) */}
                <div
                  style={{
                    gridTemplateColumns: `150px repeat(${monthDays.length}, minmax(0, 1fr))`,
                  }}
                  className="grid items-center gap-x-1 pb-0.5"
                >
                  <div />
                  {monthDays.map((day) => (
                    <div key={`hdr-${day.key}`} className="flex justify-center">
                      <span
                        className={`text-[9px] font-mono leading-none px-1 py-0.5 rounded ${
                          day.isToday
                            ? 'bg-zinc-200 text-black font-bold'
                            : 'text-zinc-400 font-medium'
                        }`}
                      >
                        {day.label}
                      </span>
                    </div>
                  ))}
                </div>

                {/* 3 Compact Centered Habit Rows */}
                <div className="flex-1 flex flex-col justify-evenly divide-y divide-white/[0.05]">
                  {topThree.map((habit, hIdx) => {
                    const streak = computeStreak(habit.completedDates);
                    return (
                      <div
                        key={habit.id}
                        style={{
                          gridTemplateColumns: `150px repeat(${monthDays.length}, minmax(0, 1fr))`,
                        }}
                        className={`grid items-center gap-x-1 py-0.5 rounded-lg transition-colors ${
                          hIdx === 0 ? 'bg-white/[0.03]' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        {/* Left: Streak Pill + Habit Name */}
                        <div className="flex items-center gap-1.5 min-w-0 pr-1.5">
                          <span
                            style={{
                              color: habit.color,
                              backgroundColor: `${habit.color}1f`,
                              borderColor: `${habit.color}33`,
                            }}
                            className="inline-flex items-center px-1.5 py-0.5 rounded-full border text-[9px] font-mono font-bold shrink-0"
                          >
                            {streak}d
                          </span>
                          <span className="text-[11px] font-semibold text-white truncate">
                            {habit.name}
                          </span>
                        </div>

                        {/* Right: 15 or 16 Compact Day Squares */}
                        {monthDays.map((day) => {
                          const done = habit.completedDates.includes(day.key);
                          return (
                            <div
                              key={day.key}
                              className={`flex items-center justify-center h-full ${
                                day.isToday ? 'bg-white/[0.04] rounded' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleHabitDate(habit.id, day.key)}
                                title={`${habit.name} · ${day.key}`}
                                style={{
                                  backgroundColor: done ? habit.color : '#16171c',
                                  borderColor: day.isToday
                                    ? habit.color
                                    : done
                                      ? habit.color
                                      : 'rgba(255,255,255,0.16)',
                                  boxShadow:
                                    day.isToday && !done
                                      ? `0 0 0 1px ${habit.color}66`
                                      : undefined,
                                }}
                                className={`w-4 h-4 rounded-[4px] border transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                                  day.isToday ? 'ring-1 ring-offset-1 ring-offset-[#090a0d]' : ''
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'ailimits': {
        const provider = aiProviders[activeAiIdx % Math.max(1, aiProviders.length)] || null;
        const accentMap: Record<string, string> = {
          claude: '#f97316',
          codex: '#10b981',
          antigravity: '#38bdf8',
          deepseek: '#6366f1',
          opencode: '#a855f7',
        };
        const accent = provider ? accentMap[provider.id] || '#f59e0b' : '#f59e0b';
        return (
          /* ============================================================ */
          /* SLIDE: AI LIMITS TRACKER (CLAUDE, CODEX, AGY, DEEPSEEK, OC)  */
          /* ============================================================ */
          <div className="w-full shrink-0 h-full flex items-center justify-between px-3 py-1 gap-3">
            {!provider ? (
              <div className="w-full h-full rounded-2xl bg-[#121316] border border-white/[0.08] flex items-center justify-center text-xs text-zinc-400">
                Scanning installed AI providers...
              </div>
            ) : (
              <>
                {/* Left: Clickable Provider Switcher with Large Centered Claude Code & Antigravity Logos */}
                <button
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    setActiveAiIdx((prev) => (prev + 1) % Math.max(1, aiProviders.length));
                  }}
                  title="Click to cycle installed AI providers"
                  className="relative w-[165px] h-full rounded-2xl bg-[#121316] hover:bg-[#17181d] border border-white/[0.08] p-2.5 flex flex-col items-center justify-center gap-1.5 text-center shrink-0 cursor-pointer transition-colors"
                >
                  <span className="absolute top-2 right-2.5 text-[9px] font-mono text-zinc-500">
                    {(activeAiIdx % Math.max(1, aiProviders.length)) + 1}/{aiProviders.length} ↻
                  </span>

                  <div className="flex items-center justify-center shrink-0">
                    {provider.id === 'claude' ? (
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="w-12 h-12">
                        <title>Claude Code</title>
                        <path
                          clipRule="evenodd"
                          d="M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z"
                          fill="#D97757"
                          fillRule="evenodd"
                        />
                      </svg>
                    ) : provider.id === 'antigravity' ? (
                      <svg viewBox="0 0 16 15" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-12 h-11">
                        <mask id="agy_notch_mask" style={{ maskType: 'alpha' }} maskUnits="userSpaceOnUse" x="0" y="0" width="16" height="15">
                          <path d="M14.0777 13.984C14.945 14.6345 16.2458 14.2008 15.0533 13.0084C11.476 9.53949 12.2349 0 7.79033 0C3.34579 0 4.10461 9.53949 0.527295 13.0084C-0.773543 14.3092 0.635692 14.6345 1.50293 13.984C4.86344 11.7076 4.64663 7.69664 7.79033 7.69664C10.934 7.69664 10.7172 11.7076 14.0777 13.984Z" fill="black" />
                        </mask>
                        <g mask="url(#agy_notch_mask)">
                          <g filter="url(#agy_f0)">
                            <path d="M-0.658907 -3.2306C-0.922679 -0.906781 1.07986 1.22861 3.81388 1.53894C6.54791 1.84927 8.97811 0.217009 9.24188 -2.10681C9.50565 -4.43063 7.50312 -6.56602 4.76909 -6.87635C2.03506 -7.18667 -0.395135 -5.55442 -0.658907 -3.2306Z" fill="#FFE432" />
                          </g>
                          <g filter="url(#agy_f1)">
                            <path d="M9.88233 4.36642C10.5673 7.31568 13.566 9.13902 16.5801 8.43896C19.5942 7.73891 21.4823 4.78056 20.7973 1.83131C20.1123 -1.11795 17.1136 -2.94128 14.0995 -2.24123C11.0854 -1.54118 9.19733 1.41717 9.88233 4.36642Z" fill="#FC413D" />
                          </g>
                          <g filter="url(#agy_f2)">
                            <path d="M-8.05291 6.34512C-7.18736 9.38883 -3.28925 10.9473 0.653774 9.82598C4.5968 8.7047 7.09158 5.32829 6.22603 2.28458C5.36048 -0.759142 1.46236 -2.31758 -2.48066 -1.19629C-6.42368 -0.0750048 -8.91846 3.3014 -8.05291 6.34512Z" fill="#00B95C" />
                          </g>
                          <g filter="url(#agy_f3)">
                            <path d="M-4.92402 8.86746C-2.75421 11.0837 0.982691 10.9438 3.42257 8.55507C5.86246 6.1663 6.08139 2.43321 3.91158 0.216963C1.74177 -1.99928 -1.99513 -1.85942 -4.43501 0.529349C-6.87489 2.91812 -7.09383 6.65122 -4.92402 8.86746Z" fill="#00B95C" />
                          </g>
                          <g filter="url(#agy_f4)">
                            <path d="M6.42819 17.2263C7.10197 20.1273 9.91278 21.953 12.7063 21.3042C15.4998 20.6553 17.2182 17.7777 16.5444 14.8767C15.8707 11.9757 13.0599 10.15 10.2663 10.7988C7.47281 11.4477 5.75441 14.3253 6.42819 17.2263Z" fill="#3186FF" />
                          </g>
                          <g filter="url(#agy_f5)">
                            <path d="M1.66508 -5.94539C0.254213 -2.80254 1.7978 0.951609 5.11277 2.43973C8.42774 3.92785 12.2588 2.58642 13.6696 -0.556431C15.0805 -3.69928 13.5369 -7.45343 10.222 -8.94155C6.90699 -10.4297 3.07594 -9.08824 1.66508 -5.94539Z" fill="#FBBC04" />
                          </g>
                          <g filter="url(#agy_f6)">
                            <path d="M-2.11428 24.3903C-5.52984 23.0496 0.307266 12.0177 1.75874 8.32038C3.21024 4.62304 7.15576 2.71272 10.5713 4.05357C13.9869 5.39442 18.0354 12.7796 16.5838 16.477C15.1323 20.1743 1.30129 25.7311 -2.11428 24.3903Z" fill="#3186FF" />
                          </g>
                          <g filter="url(#agy_f7)">
                            <path d="M18.5814 10.6598C17.6669 11.727 15.2806 11.1828 13.2514 9.44417C11.2222 7.70556 10.3185 5.43097 11.2329 4.3637C12.1473 3.29646 14.5336 3.84069 16.5628 5.57928C18.592 7.31789 19.4958 9.59249 18.5814 10.6598Z" fill="#749BFF" />
                          </g>
                          <g filter="url(#agy_f8)">
                            <path d="M11.7552 5.22715C15.5162 7.77124 19.8471 7.93838 21.4286 5.60045C23.0101 3.26253 21.2433 -0.695128 17.4823 -3.23922C13.7213 -5.78331 9.39044 -5.95044 7.80896 -3.61252C6.22747 -1.27459 7.99428 2.68306 11.7552 5.22715Z" fill="#FC413D" />
                          </g>
                          <g filter="url(#agy_f9)">
                            <path d="M-0.592149 1.08896C-1.5239 3.33663 -1.21959 5.59799 0.0875457 6.13985C1.39468 6.68171 3.20966 5.29888 4.14141 3.05121C5.07316 0.803541 4.76885 -1.45782 3.46171 -1.99968C2.15458 -2.54154 0.339602 -1.15871 -0.592149 1.08896Z" fill="#FFEE48" />
                          </g>
                        </g>
                        <defs>
                          <filter id="agy_f0" x="-2.12817" y="-8.35998" width="12.8393" height="11.383" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="0.722959" />
                          </filter>
                          <filter id="agy_f1" x="2.75168" y="-9.38089" width="25.1763" height="24.96" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="3.49513" />
                          </filter>
                          <filter id="agy_f2" x="-14.1669" y="-7.50196" width="26.5068" height="23.6338" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.97119" />
                          </filter>
                          <filter id="agy_f3" x="-12.3607" y="-7.29981" width="23.709" height="23.6846" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.97119" />
                          </filter>
                          <filter id="agy_f4" x="0.634962" y="5.02095" width="21.7027" height="22.0616" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.82351" />
                          </filter>
                          <filter id="agy_f5" x="-3.97547" y="-14.6666" width="23.2857" height="22.8313" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.5589" />
                          </filter>
                          <filter id="agy_f6" x="-7.7407" y="-0.945408" width="29.1982" height="30.1105" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.2852" />
                          </filter>
                          <filter id="agy_f7" x="6.78641" y="-0.27231" width="16.2415" height="15.5681" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.04485" />
                          </filter>
                          <filter id="agy_f8" x="3.77526" y="-8.71693" width="21.687" height="19.4212" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="1.72712" />
                          </filter>
                          <filter id="agy_f9" x="-5.40727" y="-6.39238" width="14.3639" height="16.9254" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                            <feGaussianBlur stdDeviation="2.1376" />
                          </filter>
                        </defs>
                      </svg>
                    ) : provider.id === 'codex' ? (
                      <svg viewBox="0 0 24 24" className="w-11 h-11" fill="none">
                        <path
                          d="M12 2.5L20 7.2V16.8L12 21.5L4 16.8V7.2L12 2.5Z"
                          stroke="#10b981"
                          strokeWidth="2"
                        />
                        <circle cx="12" cy="12" r="3.5" fill="#10b981" />
                      </svg>
                    ) : (
                      <Bot className="w-11 h-11" style={{ color: accent }} />
                    )}
                  </div>

                  <div className="min-w-0 w-full">
                    <div className="text-xs font-bold text-white truncate">{provider.name}</div>
                    <div className="text-[10px] font-mono text-zinc-400 truncate">
                      {provider.balanceText || provider.planOrTier}
                    </div>
                  </div>
                </button>

                {/* Center: 5-Hour & 7-Day Limit Bars */}
                <div className="flex-1 h-full rounded-2xl bg-[#121316] border border-white/[0.08] p-2.5 flex flex-col justify-between min-w-0">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-zinc-300">Rate Windows</span>
                    <span className="font-mono text-zinc-400">
                      Today: {provider.tokensToday >= 1000 ? `${(provider.tokensToday / 1000).toFixed(1)}k` : provider.tokensToday} tok · ${provider.costTodayUsd.toFixed(2)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-zinc-400 pb-0.5">
                        <span>{provider.resetFiveHourText}</span>
                        <span className="text-white font-bold">{provider.fiveHourPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${provider.fiveHourPct}%`, backgroundColor: accent }}
                          className="h-full rounded-full transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-zinc-400 pb-0.5">
                        <span>{provider.resetSevenDayText}</span>
                        <span className="text-white font-bold">{provider.sevenDayPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${provider.sevenDayPct}%`, backgroundColor: accent }}
                          className="h-full rounded-full transition-all"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right: 7-Day Sparkline + Open Full Extension */}
                <div className="w-[175px] h-full rounded-2xl bg-[#121316] border border-white/[0.08] p-2.5 flex flex-col justify-between shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-zinc-300">7-Day</span>
                    <button
                      type="button"
                      onClick={() => {
                        playHapticSound('launch');
                        onOpenExtension?.('ailimits');
                        void window.electronAPI?.setWindowPresentation?.('center', 'ailimits');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1a1b22] hover:bg-white/15 border border-white/[0.08] text-[9px] text-zinc-200 cursor-pointer"
                    >
                      <span>Details</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  </div>

                  <div className="h-11 flex items-end gap-1 pt-1">
                    {(() => {
                      const maxVal = Math.max(1, ...provider.weeklyBars);
                      return provider.weeklyBars.map((val, idx) => {
                        const hPct = Math.max(12, Math.round((val / maxVal) * 100));
                        const isToday = idx === provider.weeklyBars.length - 1;
                        return (
                          <div
                            key={idx}
                            style={{
                              height: `${hPct}%`,
                              backgroundColor: isToday ? accent : 'rgba(255,255,255,0.18)',
                            }}
                            className="flex-1 rounded-t-sm"
                          />
                        );
                      });
                    })()}
                  </div>
                </div>
              </>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div
      onMouseEnter={isExpanded ? handleMouseEnter : undefined}
      onMouseLeave={isExpanded ? handleMouseLeave : undefined}
      className={`fixed top-0 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center select-none ${
        isExpanded ? 'pointer-events-auto pb-2' : 'pointer-events-none'
      }`}
    >
      <div className="flex items-start justify-center">
        {/* Outer Left Concave Top Ear */}
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          className="shrink-0 pointer-events-none"
          aria-hidden="true"
        >
          <path d="M 18 0 L 0 0 C 10 0 18 8 18 18 Z" fill="#050507" />
        </svg>

        <motion.div
        ref={notchRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragEnter={(e) => {
          e.preventDefault();
          const currentSlideId = activeSlides[slideIndex]?.id;
          const alreadyOnDropTray =
            isExpanded &&
            (currentSlideId === 'shelf' ||
              (currentSlideId === 'favorites' && activeFavTray !== null));
          if (!isExpanded) {
            setIsExpanded(true);
            if (!activeFavTray) {
              const shelfIdx = activeSlides.findIndex((s) => s.id === 'shelf');
              if (shelfIdx !== -1) setSlideIndex(shelfIdx);
              setIsShelfDragOver(true);
            }
          } else if (!alreadyOnDropTray && currentSlideId === 'shelf') {
            setIsShelfDragOver(true);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isExpanded) setIsExpanded(true);
        }}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        initial={false}
        animate={{
          width: notchDims.width,
          height: notchDims.height,
          y: 0,
        }}
        transition={{
          duration: 0.36,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={`pointer-events-auto outline-none overflow-hidden bg-[#050507]/95 ${
          isExpanded
            ? 'rounded-b-[28px] border-b border-x border-white/[0.12]'
            : 'rounded-b-[18px] cursor-pointer border-b border-x border-white/[0.08]'
        }`}
      >
        <AnimatePresence mode="wait">
          {!isExpanded ? (
            /* ============================================================ */
            /* COLLAPSED MINI ISLAND STATE                                  */
            /* ============================================================ */
            <motion.div
              key="collapsed"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => {
                playHapticSound('click');
                setIsExpanded(true);
              }}
              className="w-full h-full px-3.5 flex items-center justify-between text-xs text-zinc-300 overflow-hidden"
            >
              <AnimatePresence mode="wait">
                {activeMiniNotif ? (
                  <motion.div
                    key={`mini-notif-${activeMiniNotif.id}`}
                    initial={{ x: 28, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -28, opacity: 0 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full flex items-center justify-between gap-2 min-w-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Bell className="w-3 h-3 text-amber-400 shrink-0 animate-pulse" />
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold shrink-0">
                        {activeMiniNotif.source}
                      </span>
                      <span className="text-[11px] font-medium text-white truncate">
                        {activeMiniNotif.title}
                      </span>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="mini-default"
                    initial={{ x: 18, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -18, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {effectivePlaying && effectiveTrackTitle ? (
                        <div className="flex items-center gap-1.5 truncate">
                          <Play className="w-2.5 h-2.5 text-amber-400 fill-amber-400 animate-pulse shrink-0" />
                          <span className="text-[11px] font-semibold text-white truncate max-w-[110px]">
                            {effectiveTrackTitle}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                          <span className="font-semibold text-zinc-200">{dayName}</span>
                          <span>•</span>
                          <span>{dateFormatted}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 font-mono font-bold text-white text-[13px] tracking-tight">
                      <span>{timeFormatted}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {weather && (
                        <div className="flex items-center gap-1 font-mono text-[11px] text-zinc-300">
                          {getWeatherIcon(weather.code)}
                          <span>{weather.temp}°</span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ) : (
            /* ============================================================ */
            /* EXPANDED NOTCH WITH DYNAMIC CONFIGURED SLIDES                */
            /* ============================================================ */
            <motion.div
              key="expanded"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full h-full px-3 pt-1.5 pb-2 flex flex-col justify-between overflow-hidden text-white"
            >
              {/* Compact Top Header Bar (Slide Label + QuickControls + Battery + Settings + Pin) */}
              <div className="relative flex items-center justify-between gap-2 px-1.5 pb-1 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-semibold text-zinc-400 tracking-wide truncate">
                    {activeSlides[slideIndex]?.name || 'QuickApps'}
                  </span>
                  {upcomingMeeting?.joinUrl && activeSlideId !== 'glance' && (
                    <button
                      type="button"
                      onClick={() => {
                        void launchShortcut({
                          id: `meet-hdr-${upcomingMeeting.id}`,
                          title: upcomingMeeting.title,
                          category: 'websites',
                          target: upcomingMeeting.joinUrl!,
                          tags: [],
                          launchCount: 0,
                        });
                      }}
                      className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-[9px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Video className="w-2.5 h-2.5" />
                      <span className="truncate max-w-[110px]">Join {upcomingMeeting.title}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* QuickControls Trigger (Click to toggle & stay open) */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        playHapticSound('click');
                        setShowQuickControls((v) => !v);
                      }}
                      title="QuickControls (Brightness, Caffeine, Bluetooth, Power)"
                      className={`p-1 rounded-full border transition-colors cursor-pointer ${
                        showQuickControls || qcCaffeine
                          ? 'bg-white text-black border-white'
                          : 'bg-[#14151a] hover:bg-white/10 border-white/[0.06] text-zinc-300 hover:text-white'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                    </button>

                    {showQuickControls && (
                      <div className="absolute right-0 top-7 w-[250px] z-50 rounded-2xl bg-[#111216] border border-white/[0.14] shadow-[0_18px_45px_rgba(0,0,0,0.9)] p-2.5 space-y-2.5">
                        {/* Brightness */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-zinc-300">
                            <span className="flex items-center gap-1 font-medium">
                              <Sun className="w-3 h-3 text-amber-400" />
                              Brightness
                            </span>
                            <span className="font-mono text-zinc-400">{qcBrightness}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            step={5}
                            value={qcBrightness}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setQcBrightness(val);
                              void quickControlsAction('brightness', val);
                            }}
                            className="w-full h-1 accent-amber-400 cursor-pointer"
                          />
                        </div>

                        {/* Toggles: Caffeine + Bluetooth */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              playHapticSound('click');
                              const res = await quickControlsAction('caffeine');
                              if (typeof res?.caffeine === 'boolean') setQcCaffeine(res.caffeine);
                            }}
                            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-xl border text-[10px] font-semibold cursor-pointer transition-colors ${
                              qcCaffeine
                                ? 'bg-amber-400 text-black border-amber-400'
                                : 'bg-[#18191f] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                            }`}
                          >
                            <Coffee className="w-3 h-3" />
                            <span>{qcCaffeine ? 'Awake On' : 'Caffeine'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              playHapticSound('click');
                              void quickControlsAction('bluetooth');
                            }}
                            className="flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[#18191f] hover:bg-white/10 border border-white/[0.08] text-[10px] font-semibold text-zinc-300 cursor-pointer"
                          >
                            <Bluetooth className="w-3 h-3 text-sky-400" />
                            <span>Bluetooth</span>
                          </button>
                        </div>

                        {/* One-Click Power Actions */}
                        <div className="grid grid-cols-4 gap-1 pt-1 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => void quickControlsAction('lock')}
                            title="Lock PC"
                            className="flex flex-col items-center gap-0.5 py-1 rounded-lg bg-[#18191f] hover:bg-white/10 text-[9px] text-zinc-300 cursor-pointer"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Lock</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void quickControlsAction('sleep')}
                            title="Sleep"
                            className="flex flex-col items-center gap-0.5 py-1 rounded-lg bg-[#18191f] hover:bg-white/10 text-[9px] text-zinc-300 cursor-pointer"
                          >
                            <Moon className="w-3 h-3 text-indigo-400" />
                            <span>Sleep</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void quickControlsAction('restart')}
                            title="Restart PC"
                            className="flex flex-col items-center gap-0.5 py-1 rounded-lg bg-[#18191f] hover:bg-amber-500/20 text-[9px] text-amber-300 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restart</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void quickControlsAction('shutdown')}
                            title="Shut Down PC"
                            className="flex flex-col items-center gap-0.5 py-1 rounded-lg bg-[#18191f] hover:bg-rose-500/20 text-[9px] text-rose-400 cursor-pointer"
                          >
                            <Power className="w-3 h-3" />
                            <span>Power</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {batteryLevel !== null && (
                    <span
                      title={batteryCharging ? 'Charging' : 'Battery'}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.06] text-[10px] font-mono text-zinc-300"
                    >
                      {batteryCharging ? (
                        <BatteryCharging className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Battery className="w-3 h-3 text-zinc-400" />
                      )}
                      <span>{batteryLevel}%</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      onOpenExtension?.('settings');
                      void window.electronAPI?.setWindowPresentation?.('center', 'settings');
                    }}
                    title="Open Settings"
                    className="p-1 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.06] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <Settings className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('click');
                      const next = !isNotchPinned;
                      setIsNotchPinned(next);
                      void setTopNotchPinnedRight(false);
                    }}
                    title={isNotchPinned ? 'Unpin notch (auto-collapse on leave)' : 'Pin notch open at center'}
                    className={`p-1 rounded-full border transition-colors cursor-pointer ${
                      isNotchPinned
                        ? 'bg-amber-400 text-black border-amber-400'
                        : 'bg-[#14151a] hover:bg-white/10 border-white/[0.06] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                </div>
              </div>
              {/* Slide Navigation Arrows */}
              {slideIndex > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playHapticSound('click');
                    setSlideIndex((prev) => Math.max(0, prev - 1));
                  }}
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 z-30 w-6 h-6 rounded-full bg-black/70 hover:bg-white/20 border border-white/10 text-white flex items-center justify-center cursor-pointer transition-all shadow-md active:scale-95"
                  title="Previous Slide"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}

              {slideIndex < activeSlides.length - 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playHapticSound('click');
                    setSlideIndex((prev) => Math.min(activeSlides.length - 1, prev + 1));
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 z-30 w-6 h-6 rounded-full bg-black/70 hover:bg-white/20 border border-white/10 text-white flex items-center justify-center cursor-pointer transition-all shadow-md active:scale-95"
                  title="Next Slide"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Slide Track */}
              <div className="w-full flex-1 overflow-hidden">
                <div
                  className="flex w-full h-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{ transform: `translateX(-${slideIndex * 100}%)` }}
                >
                  {activeSlides.map((slide) => (
                    <div key={slide.id} className="w-full shrink-0 h-full">
                      {renderSlideContent(slide.id)}
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic Slide Indicators based on active slides */}
              <div className="w-full flex items-center justify-center gap-1.5 pt-1">
                {activeSlides.map((slide, idx) => (
                  <button
                    key={`dot-${slide.id}`}
                    type="button"
                    onClick={() => {
                      playHapticSound('click');
                      setSlideIndex(idx);
                    }}
                    className={`h-1 rounded-full cursor-pointer transition-all duration-300 ${
                      slideIndex === idx ? 'w-5 bg-amber-400' : 'w-1.5 bg-white/20 hover:bg-white/40'
                    }`}
                    title={slide.name}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

        {/* Outer Right Concave Top Ear */}
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          className="shrink-0 pointer-events-none"
          aria-hidden="true"
        >
          <path d="M 0 0 L 18 0 C 8 0 0 8 0 18 Z" fill="#050507" />
        </svg>
      </div>

      {/* Floating Rounded Menubar Pill Beneath Main Notch */}
      <AnimatePresence>
        {isExpanded && (
          <div className="pt-2 pointer-events-auto flex justify-center">
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.94 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={handleMouseEnter}
              className="pointer-events-auto px-2 py-1 rounded-full bg-[#050507]/95 border border-white/[0.12] flex items-center gap-1"
            >
            {activeSlides.map((slide, idx) => {
              const isActive = slideIndex === idx;
              const SlideIcon =
                slide.id === 'glance'
                  ? Home
                  : slide.id === 'music'
                    ? Music
                    : slide.id === 'notifications'
                      ? Bell
                      : slide.id === 'favorites'
                        ? LayoutGrid
                        : slide.id === 'cue'
                          ? Flower2
                          : slide.id === 'clipboard'
                            ? ClipboardList
                            : slide.id === 'shelf'
                              ? Folder
                              : slide.id === 'habits'
                                ? Flame
                                : Gauge;
              return (
                <button
                  key={`pill-${slide.id}`}
                  type="button"
                  onClick={() => {
                    playHapticSound('click');
                    selectSlideIndex(idx);
                  }}
                  title={slide.name}
                  className={`relative p-1.5 rounded-full transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-black shadow-sm scale-105'
                      : 'text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <SlideIcon className="w-3.5 h-3.5" />
                  {slide.id === 'notifications' && notchNotifications.length > 0 && !isActive && (
                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-rose-500" />
                  )}
                </button>
              );
            })}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
