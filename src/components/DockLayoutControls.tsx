import React from 'react';
import { AppSettings } from '../types';

interface DockLayoutControlsProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  compact?: boolean;
}

const optionClass = (selected: boolean, compact: boolean) =>
  `${compact ? 'py-1.5 px-2 text-[10px]' : 'p-2.5 text-xs'} rounded-lg font-medium transition-colors ${
    selected
      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
  }`;

export const DockLayoutControls: React.FC<DockLayoutControlsProps> = ({
  settings,
  onUpdateSettings,
  compact = false,
}) => (
  <div className={compact ? 'space-y-3' : 'space-y-4'}>
    <div>
      <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
        Screen edge
      </label>
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.04]">
        {(['left', 'right'] as const).map((position) => (
          <button
            key={position}
            type="button"
            onClick={() => onUpdateSettings({ position })}
            className={optionClass(settings.position === position, true)}
          >
            {position === 'left' ? 'Left edge' : 'Right edge'}
          </button>
        ))}
      </div>
    </div>

    <div>
      <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
        Panel height
      </label>
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.04]">
        {(['small', 'medium', 'large'] as const).map((panelSize) => (
          <button
            key={panelSize}
            type="button"
            onClick={() => onUpdateSettings({ panelSize })}
            className={optionClass(settings.panelSize === panelSize, true)}
          >
            {panelSize[0].toUpperCase() + panelSize.slice(1)}
          </button>
        ))}
      </div>
    </div>

    <div>
      <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
        Vertical position
      </label>
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.04]">
        {(['top', 'center', 'bottom'] as const).map((panelAlignment) => (
          <button
            key={panelAlignment}
            type="button"
            onClick={() => onUpdateSettings({ panelAlignment })}
            className={optionClass(settings.panelAlignment === panelAlignment, true)}
          >
            {panelAlignment[0].toUpperCase() + panelAlignment.slice(1)}
          </button>
        ))}
      </div>
    </div>
  </div>
);
