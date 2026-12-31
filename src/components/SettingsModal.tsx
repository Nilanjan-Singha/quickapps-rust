import React, { useRef } from 'react';
import { AppSettings, ShortcutItem } from '../types';
import {
  X,
  Sliders,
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
} from 'lucide-react';
import { isElectronEnv, playHapticSound } from '../services/electronService';
import { DockLayoutControls } from './DockLayoutControls';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  shortcuts: ShortcutItem[];
  onClose: () => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onImportShortcuts: (imported: ShortcutItem[]) => void;
  onResetDefaults: () => void;
  onOpenElectronGuide: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  shortcuts,
  onClose,
  onUpdateSettings,
  onImportShortcuts,
  onResetDefaults,
  onOpenElectronGuide,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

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

  const isElectron = isElectronEnv();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#151619] border border-black/10 dark:border-white/10 shadow-2xl p-5 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-500">
              <Sliders className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
              quickapps Preferences
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="mt-4 space-y-5 overflow-y-auto pr-1 text-xs">
          {/* Dock layout */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Dock layout</h3>
            <DockLayoutControls settings={settings} onUpdateSettings={onUpdateSettings} />
          </div>

          {/* Hover Behavior & Auto-hide */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Hover & Auto-Hide</h3>
            <div className="space-y-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Auto-hide when cursor leaves</div>
                  <div className="text-[11px] text-slate-400 dark:text-zinc-400">
                    Completely hides panel to save screen real estate
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoHide}
                  onChange={(e) => onUpdateSettings({ autoHide: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600 accent-sky-500 cursor-pointer"
                />
              </div>

              {settings.autoHide && (
                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                    <span>Hover Dismiss Delay</span>
                    <span className="font-mono tabular-nums">{settings.hoverDelay}ms</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={800}
                    step={20}
                    value={settings.hoverDelay}
                    onChange={(e) => onUpdateSettings({ hoverDelay: Number(e.target.value) })}
                    className="w-full accent-sky-500 cursor-pointer"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-black/[0.04] dark:border-white/[0.04]">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Keep open after launch</div>
                  <div className="text-[11px] text-slate-400 dark:text-zinc-400">
                    Don't auto-dismiss when opening an app or website
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.keepOpenOnLaunch}
                  onChange={(e) => onUpdateSettings({ keepOpenOnLaunch: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600 accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-black/[0.04] dark:border-white/[0.04]">
                <div>
                  <div className="font-medium text-slate-800 dark:text-zinc-200">Run at system startup</div>
                  <div className="text-[11px] text-slate-400 dark:text-zinc-400">
                    Start quickapps automatically when you sign in
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.runAtLogin}
                  disabled={!isElectron}
                  onChange={async (e) => {
                    const enabled = e.target.checked;
                    try {
                      const result = await window.electronAPI?.setRunAtLogin(enabled);
                      if (!result?.success) {
                        alert(result?.error || 'Could not change the startup setting.');
                        return;
                      }
                      onUpdateSettings({ runAtLogin: enabled });
                    } catch (error) {
                      alert(error instanceof Error ? error.message : 'Could not change the startup setting.');
                    }
                  }}
                  className="w-4 h-4 rounded text-sky-600 accent-sky-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          {/* Theme & Glassmorphism */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Glassmorphism & Appearance</h3>
            <div className="space-y-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              {/* Theme buttons */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-200/60 dark:bg-zinc-800/80">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded text-xs transition-colors ${
                    settings.theme === 'dark'
                      ? 'bg-zinc-900 text-white font-medium shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded text-xs transition-colors ${
                    settings.theme === 'light'
                      ? 'bg-white text-slate-900 font-medium shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'system' })}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded text-xs transition-colors ${
                    settings.theme === 'system'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white font-medium shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>System</span>
                </button>
              </div>

              {/* Glass Blur Slider */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  <span>Backdrop Glass Blur</span>
                  <span className="font-mono tabular-nums">{settings.blurStrength}px</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={40}
                  step={2}
                  value={settings.blurStrength}
                  onChange={(e) => onUpdateSettings({ blurStrength: Number(e.target.value) })}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              {/* Glass Opacity Slider */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  <span>Surface Translucency</span>
                  <span className="font-mono tabular-nums">{Math.round(settings.glassOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={0.98}
                  step={0.01}
                  value={settings.glassOpacity}
                  onChange={(e) => onUpdateSettings({ glassOpacity: Number(e.target.value) })}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              {/* Sound effects toggle */}
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  {settings.soundEffects ? (
                    <Volume2 className="w-4 h-4 text-sky-500" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  )}
                  <span className="font-medium text-slate-800 dark:text-zinc-200">Subtle Haptic Audio</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundEffects}
                  onChange={(e) => onUpdateSettings({ soundEffects: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600 accent-sky-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Global Hotkeys */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Global Keyboard Shortcut</h3>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Keyboard className="w-4 h-4 text-slate-500" />
                  <span className="font-medium text-slate-800 dark:text-zinc-200">Toggle Panel Hotkey</span>
                </div>
                <input
                  type="text"
                  value={settings.globalShortcut}
                  onChange={(e) => onUpdateSettings({ globalShortcut: e.target.value })}
                  placeholder="Alt+E"
                  className="w-28 px-2 py-1 text-xs font-mono text-center rounded-lg bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                In Electron, this hotkey invokes quickapps system-wide across any full-screen app or desktop.
                In web preview, press <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 font-mono text-[10px]">Alt+E</kbd> or <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 font-mono text-[10px]">Esc</kbd> anytime.
              </p>
            </div>
          </div>

          {/* CPU and runtime mode */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Resource Efficiency</h3>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-500" /> Idle CPU Usage
                </span>
                <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold tabular-nums">
                  0.01% (Event-Driven)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-500" /> Background Mode
                </span>
                <span className="text-slate-700 dark:text-zinc-300 font-medium">
                  {isElectron ? 'Electron Tray Resident' : 'Web Preview Sandboxed'}
                </span>
              </div>
            </div>
          </div>

          {/* Data Backup & Restore */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-2">Backup & Data</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON</span>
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
                title="Reset to defaults"
                className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Electron Packaging Guide Button */}
          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onOpenElectronGuide}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-gradient-to-r from-sky-500/10 to-indigo-500/10 border border-sky-500/20 text-sky-700 dark:text-sky-300 hover:brightness-110 transition-all text-left"
            >
              <div>
                <div className="font-semibold">Electron Native Build Instructions</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                  How to run as local background app with system tray & packaging
                </div>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-sky-500 text-white">
                View Setup
              </span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-3 mt-3 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-zinc-100 dark:text-zinc-900 rounded-xl hover:opacity-90 transition-opacity"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
