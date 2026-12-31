import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, ShortcutItem, NotchSlideConfig } from '../types';
import {
  ArrowLeft,
  Moon,
  Sun,
  Monitor,
  Volume2,
  VolumeX,
  Download,
  Upload,
  RotateCcw,
  Layers,
  Keyboard,
  ShieldCheck,
  Eye,
  EyeOff,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Sliders,
  Settings as SettingsIcon,
  Pin,
  LayoutGrid,
} from 'lucide-react';
import {
  isElectronEnv,
  playHapticSound,
  setTopNotchVisible,
  setTopNotchAlwaysOnTop,
  openExternalLink,
  contextMenuStatus,
  contextMenuRegister,
} from '../services/electronService';
import { DockLayoutControls } from './DockLayoutControls';

interface SidebarSettingsViewProps {
  settings: AppSettings;
  shortcuts: ShortcutItem[];
  onBack: () => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onImportShortcuts: (imported: ShortcutItem[]) => void;
  onResetDefaults: () => void;
}

const DEFAULT_NOTCH_SLIDES: NotchSlideConfig[] = [
  { id: 'glance', name: 'Glance & Music', description: 'Music player, live clock, weather, pomodoro, to-dos', enabled: true },
  { id: 'favorites', name: 'Favorites Grid', description: 'Pinned apps, websites, folders, and extensions', enabled: true },
  { id: 'cue', name: 'Cue (Capture)', description: 'Quick note taking, link cards, and Among Us helper', enabled: true },
  { id: 'clipboard', name: 'Clipboard Vault', description: 'Recent clipboard history and quick re-copy', enabled: true },
  { id: 'shelf', name: 'File Shelf', description: 'Drop files & folders here — synced with Pinboard', enabled: true },
  { id: 'habits', name: 'QuickHabits', description: 'Top 3 habit streaks with GitHub-style weekly squares', enabled: true },
  { id: 'ailimits', name: 'AI Limits', description: 'Live Claude, Codex, Antigravity, DeepSeek & opencode limits', enabled: true },
];

export const SidebarSettingsView: React.FC<SidebarSettingsViewProps> = ({
  settings,
  shortcuts,
  onBack,
  onUpdateSettings,
  onImportShortcuts,
  onResetDefaults,
}) => {
  const [activeTab, setActiveTab] = useState<'general' | 'edge' | 'notch'>('general');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'checking' | 'latest'>('idle');
  const [deepseekKey, setDeepseekKey] = useState<string>(() => {
    try {
      return localStorage.getItem('quickapps_deepseek_api_key_v1') || '';
    } catch {
      return '';
    }
  });
  const [deepseekSaved, setDeepseekSaved] = useState(false);
  const [contextMenuEnabled, setContextMenuEnabled] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isElectron = isElectronEnv();

  useEffect(() => {
    if (!isElectron) return;
    void contextMenuStatus().then((res) => setContextMenuEnabled(Boolean(res?.registered)));
  }, [isElectron]);

  const notchSlides: NotchSlideConfig[] = useMemo(() => {
    const raw =
      settings.notchSlides && settings.notchSlides.length > 0
        ? [...settings.notchSlides]
        : [...DEFAULT_NOTCH_SLIDES];
    for (const def of DEFAULT_NOTCH_SLIDES) {
      if (!raw.some((s) => s.id === def.id)) {
        raw.push(def);
      }
    }
    return raw;
  }, [settings.notchSlides]);

  const handleExport = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(shortcuts, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', 'quickapps-shortcuts-backup.json');
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    playHapticSound('click');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (Array.isArray(parsed)) {
          onImportShortcuts(parsed);
          playHapticSound('launch');
        }
      } catch {
        alert('Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  // Notch Slide Config Actions
  const toggleSlideEye = (id: string) => {
    playHapticSound('click');
    const updated = notchSlides.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    onUpdateSettings({ notchSlides: updated });
  };

  const moveSlide = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= notchSlides.length) return;
    playHapticSound('click');
    const copy = [...notchSlides];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    onUpdateSettings({ notchSlides: copy });
  };

  const handleDragStart = (idx: number) => {
    setDraggedIndex(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === idx) return;
    moveSlide(draggedIndex, idx);
    setDraggedIndex(idx);
  };

  const handleDrop = () => {
    setDraggedIndex(null);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="p-3.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-semibold text-xs">Settings</span>
          </button>
        </div>

        {/* 3 Tabs: General / Edge / Top Notch */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/60 dark:bg-zinc-800/80 border border-black/[0.04] dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setActiveTab('general');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
              activeTab === 'general'
                ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SettingsIcon className="w-3.5 h-3.5" />
            <span>General</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setActiveTab('edge');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
              activeTab === 'edge'
                ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Edge</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setActiveTab('notch');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
              activeTab === 'notch'
                ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Top Notch</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 custom-scrollbar">
        {activeTab === 'general' ? (
          /* ============================================================ */
          /* GENERAL SETTINGS TAB                                         */
          /* ============================================================ */
          <>
            {/* Startup & Theme */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100">
                    Autostart on boot
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">
                    Launch quickapps silently in background tray on sign-in
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.runAtLogin}
                  disabled={!isElectron}
                  onChange={async (event) => {
                    const enabled = event.target.checked;
                    try {
                      const result = await window.electronAPI?.setRunAtLogin(enabled);
                      if (!result?.success) {
                        alert(result?.error || 'Could not change the startup setting.');
                        return;
                      }
                      onUpdateSettings({ runAtLogin: enabled });
                      playHapticSound('click');
                    } catch (error) {
                      alert(error instanceof Error ? error.message : 'Could not change the startup setting.');
                    }
                  }}
                  className="w-4 h-4 rounded accent-amber-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                />
              </div>

              <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100">
                    Windows Explorer Right-Click Menu
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">
                    Add QuickApps actions (Convert, Compress, FolderView, Zip, SpaceHog) to files & folders
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={contextMenuEnabled}
                  disabled={!isElectron}
                  onChange={async (event) => {
                    const enable = event.target.checked;
                    const res = await contextMenuRegister(enable);
                    if (res.success) {
                      setContextMenuEnabled(Boolean(res.registered));
                      playHapticSound('click');
                    }
                  }}
                  className="w-4 h-4 rounded accent-amber-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                />
              </div>

              <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100">Theme</div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">
                    Choose light, dark, or match Windows
                  </div>
                </div>
                <select
                  value={settings.theme}
                  onChange={(e) => {
                    onUpdateSettings({ theme: e.target.value as 'dark' | 'light' | 'system' });
                    playHapticSound('click');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-800 dark:text-zinc-100 outline-none cursor-pointer"
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                  <option value="system">System (Auto)</option>
                </select>
              </div>

              <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100">Edge Dock Mode</div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">
                    Normal shows apps, websites & folders; Extensions Only shows extensions
                  </div>
                </div>
                <select
                  value={settings.edgeDisplayMode || 'normal'}
                  onChange={(e) => {
                    onUpdateSettings({ edgeDisplayMode: e.target.value as 'normal' | 'extensions' });
                    playHapticSound('click');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-800 dark:text-zinc-100 outline-none cursor-pointer shrink-0"
                >
                  <option value="normal">Normal Mode</option>
                  <option value="extensions">Extensions Only</option>
                </select>
              </div>

              <div className="pt-2 border-t border-black/[0.04] dark:border-white/[0.04] space-y-1.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-zinc-100">
                      DeepSeek API Key (AI Limits)
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-zinc-400">
                      Optional key for live DeepSeek balance &amp; peak/off-peak tracking
                    </div>
                  </div>
                  {deepseekSaved && (
                    <span className="text-[10px] font-mono text-emerald-500">Saved</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="password"
                    value={deepseekKey}
                    onChange={(e) => setDeepseekKey(e.target.value)}
                    placeholder="sk-..."
                    className="flex-1 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-zinc-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem('quickapps_deepseek_api_key_v1', deepseekKey.trim());
                      } catch {}
                      setDeepseekSaved(true);
                      setTimeout(() => setDeepseekSaved(false), 1600);
                      playHapticSound('click');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-black text-[11px] font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>

            {/* Backup */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2">
              <div className="font-semibold text-slate-800 dark:text-zinc-100">Backup</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors text-[11px] font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors text-[11px] font-medium cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleFileImport}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={onResetDefaults}
                  title="Reset defaults"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        ) : activeTab === 'notch' ? (
          /* ============================================================ */
          /* TOP NOTCH CONFIGURATION TAB                                  */
          /* ============================================================ */
          <>
            {/* Show Top Notch On/Off */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                    <LayoutGrid className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Show Top Notch</span>
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400 pt-0.5">
                    Show the notch bar at the top of your screen
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.showTopNotch !== false}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    onUpdateSettings({ showTopNotch: enabled });
                    void setTopNotchVisible(enabled);
                    playHapticSound('click');
                  }}
                  className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-black/[0.04] dark:border-white/[0.04]">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-zinc-100 flex items-center gap-1.5">
                    <Pin className="w-3.5 h-3.5 text-amber-500" />
                    <span>Pin Mini Bar Over Fullscreen</span>
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400 pt-0.5">
                    Keep the mini notch bar above fullscreen &amp; active apps
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.topNotchAlwaysOnTop !== false}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    onUpdateSettings({ topNotchAlwaysOnTop: enabled });
                    void setTopNotchAlwaysOnTop(enabled);
                    playHapticSound('click');
                  }}
                  className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Slide Order & Visibility (Drag Interface, Eye On/Off) */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-zinc-100">
                  Notch Slides
                </span>
                <span className="text-[10px] text-slate-400 dark:text-zinc-400 font-mono">
                  Drag to reorder
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-normal">
                Use the eye toggle to show or hide slides in the notch. Reorder with the drag handle or arrow buttons.
              </p>

              <div className="space-y-1.5 pt-1">
                {notchSlides.map((slide, idx) => (
                  <div
                    key={slide.id}
                    draggable
                    onDragStart={() => handleDragStart(idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDrop={handleDrop}
                    className={`flex items-center justify-between p-2 rounded-xl border transition-all ${
                      slide.enabled
                        ? 'bg-white dark:bg-zinc-800/90 border-slate-200 dark:border-white/10 shadow-sm'
                        : 'bg-slate-100/60 dark:bg-zinc-900/40 border-slate-200/60 dark:border-white/[0.04] opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {/* Drag Handle */}
                      <div
                        className="cursor-grab active:cursor-grabbing text-slate-400 dark:text-zinc-500 hover:text-slate-600 dark:hover:text-zinc-300"
                        title="Drag to reorder"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-zinc-100">
                            {slide.name}
                          </span>
                          <span className="text-[9px] font-mono text-slate-400 dark:text-zinc-500">
                            #{idx + 1}
                          </span>
                        </div>
                        <p className="text-[9px] text-slate-400 dark:text-zinc-400 truncate">
                          {slide.description}
                        </p>
                      </div>
                    </div>

                    {/* Actions: Up/Down arrows & Eye toggle */}
                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      <button
                        type="button"
                        onClick={() => moveSlide(idx, idx - 1)}
                        disabled={idx === 0}
                        className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                        title="Move Up"
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => moveSlide(idx, idx + 1)}
                        disabled={idx === notchSlides.length - 1}
                        className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                        title="Move Down"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSlideEye(slide.id)}
                        className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                          slide.enabled
                            ? 'text-amber-500 bg-amber-500/10 hover:bg-amber-500/20'
                            : 'text-slate-400 dark:text-zinc-500 hover:text-slate-600 dark:hover:text-zinc-300'
                        }`}
                        title={slide.enabled ? 'Hide slide' : 'Show slide'}
                      >
                        {slide.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Notch Dimensions & Peek Guidance */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-1.5">
              <span className="font-semibold text-slate-800 dark:text-zinc-200 block">
                Peek & Hover Behavior
              </span>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                Hover over the mini notch pill at the top of your display to expand it smoothly. Move your cursor away to return to the discreet mini island.
              </p>
            </div>
          </>
        ) : (
          /* ============================================================ */
          /* EDGE LAUNCHER CONFIGURATION TAB                              */
          /* ============================================================ */
          <>
            <DockLayoutControls settings={settings} onUpdateSettings={onUpdateSettings} compact />

            {/* Auto-Hide & Hover Behavior */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Auto-hide on leave</div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">Hides completely to save screen space</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoHide}
                  onChange={(e) => onUpdateSettings({ autoHide: e.target.checked })}
                  className="w-4 h-4 rounded accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>

              {settings.autoHide && (
                <div>
                  <div className="flex justify-between text-[10px] text-slate-500 dark:text-zinc-400 mb-1">
                    <span>Dismiss delay</span>
                    <span className="font-mono tabular-nums">{settings.hoverDelay}ms</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={700}
                    step={20}
                    value={settings.hoverDelay}
                    onChange={(e) => onUpdateSettings({ hoverDelay: Number(e.target.value) })}
                    className="w-full accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1 border-t border-black/[0.03] dark:border-white/[0.03]">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Keep open on launch</div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">Don't close after clicking shortcut</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.keepOpenOnLaunch}
                  onChange={(e) => onUpdateSettings({ keepOpenOnLaunch: e.target.checked })}
                  className="w-4 h-4 rounded accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-black/[0.03] dark:border-white/[0.03]">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Pin Edge Sidebar</div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-400">Keep Edge Dock open on screen</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.isPinned}
                  onChange={(e) => onUpdateSettings({ isPinned: e.target.checked })}
                  className="w-4 h-4 rounded accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>

              <div className="pt-1 border-t border-black/[0.03] dark:border-white/[0.03]">
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-zinc-400 mb-1">
                  <span>Edge Trigger Width</span>
                  <span className="font-mono tabular-nums">{settings.edgeSensorWidth}px</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={24}
                  step={2}
                  value={settings.edgeSensorWidth}
                  onChange={(e) => onUpdateSettings({ edgeSensorWidth: Number(e.target.value) })}
                  className="w-full accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>
            </div>

            {/* Glassmorphism & Audio */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-3">

              <div>
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-zinc-400 mb-1">
                  <span>Glass Blur Strength</span>
                  <span className="font-mono tabular-nums">{settings.blurStrength}px</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={40}
                  step={2}
                  value={settings.blurStrength}
                  onChange={(e) => onUpdateSettings({ blurStrength: Number(e.target.value) })}
                  className="w-full accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] text-slate-500 dark:text-zinc-400 mb-1">
                  <span>Glass Opacity</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.glassOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={0.98}
                  step={0.01}
                  value={settings.glassOpacity}
                  onChange={(e) => onUpdateSettings({ glassOpacity: Number(e.target.value) })}
                  className="w-full accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-1.5">
                  {settings.soundEffects ? (
                    <Volume2 className="w-3.5 h-3.5 text-slate-800 dark:text-zinc-200" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span className="font-medium text-slate-800 dark:text-zinc-200">Haptic Audio</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundEffects}
                  onChange={(e) => onUpdateSettings({ soundEffects: e.target.checked })}
                  className="w-4 h-4 rounded accent-slate-900 dark:accent-zinc-100 cursor-pointer"
                />
              </div>
            </div>

            {/* Global Keyboard Shortcut */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-zinc-200">
                  <Keyboard className="w-3.5 h-3.5 text-slate-400" />
                  <span>Global Hotkey</span>
                </div>
                <input
                  type="text"
                  value={settings.globalShortcut}
                  onChange={(e) => onUpdateSettings({ globalShortcut: e.target.value })}
                  placeholder="Alt+E"
                  className="w-20 px-2 py-0.5 text-[11px] font-mono text-center rounded bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                System-wide toggle hotkey.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
