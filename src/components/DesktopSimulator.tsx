import React, { useState } from 'react';
import { AppSettings, ShortcutItem } from '../types';
import {
  Monitor,
  Laptop,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Layers,
  Terminal,
  Code2,
  FileCode,
  FolderGit,
  ArrowRight,
  EyeOff,
  Info,
} from 'lucide-react';

interface DesktopSimulatorProps {
  settings: AppSettings;
  shortcuts: ShortcutItem[];
  isOpen: boolean;
  onToggleOpen: () => void;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onOpenElectronGuide: () => void;
  onLaunch: (item: ShortcutItem) => void;
}

export const DesktopSimulator: React.FC<DesktopSimulatorProps> = ({
  settings,
  shortcuts,
  isOpen,
  onToggleOpen,
  onUpdateSettings,
  onOpenElectronGuide,
  onLaunch,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-30 max-w-xl w-[94%] transition-all duration-200">
      <div className="rounded-2xl bg-white/80 dark:bg-[#121316]/90 backdrop-blur-xl border border-black/10 dark:border-white/10 shadow-xl px-3 py-2 text-xs flex items-center justify-between gap-3 text-slate-700 dark:text-zinc-300">
        {/* Left: Brand info */}
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-bold tracking-tight text-slate-900 dark:text-white">
            quickapps
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-zinc-400">
            {settings.position === 'right' ? 'Docked Right' : 'Docked Left'} · {isOpen ? 'Expanded' : 'Hover to Open'}
          </span>
        </div>

        {/* Center: Quick toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                position: settings.position === 'right' ? 'left' : 'right',
              })
            }
            className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 transition-colors"
          >
            Flip to {settings.position === 'right' ? 'Left' : 'Right'}
          </button>

          <button
            type="button"
            onClick={onToggleOpen}
            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
              isOpen
                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700'
            }`}
          >
            {isOpen ? 'Close' : 'Reveal'}
          </button>

          <button
            type="button"
            onClick={onOpenElectronGuide}
            className="hidden md:flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 transition-all border border-black/10 dark:border-white/10"
          >
            <Terminal className="w-3 h-3" />
            <span>Electron Setup</span>
          </button>
        </div>

        {/* Right: Hide Preview Bar */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Hide preview bar"
            onClick={() => onUpdateSettings({ showPreviewChrome: false })}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
