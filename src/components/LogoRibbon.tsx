import React from 'react';
import { ShortcutItem } from '../types';
import { CachedLogo } from './CachedLogo';
import { playHapticSound } from '../services/electronService';

interface LogoRibbonProps {
  shortcuts: ShortcutItem[];
  onLaunch: (item: ShortcutItem) => void;
}

export const LogoRibbon: React.FC<LogoRibbonProps> = ({ shortcuts, onLaunch }) => {
  // Filter items that have a logoUrl or high priority
  const logoItems = shortcuts.slice(0, 14);

  if (logoItems.length === 0) return null;

  return (
    <div className="px-3.5 pt-1 pb-2 shrink-0">
      <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-zinc-400 mb-1.5 px-0.5">
        <span>Quick Dock</span>
        <span className="text-[10px] text-slate-400 dark:text-zinc-400 font-mono">1-Click Launch</span>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1.5 pt-0.5 no-scrollbar scroll-smooth">
        {logoItems.map((item) => {
          return (
            <button
              key={item.id}
              type="button"
              title={`${item.title}${item.hotkey ? ` (${item.hotkey})` : ''}`}
              onClick={() => onLaunch(item)}
              onMouseEnter={() => playHapticSound('hover')}
              className="group relative flex-shrink-0 w-11 h-11 rounded-2xl p-1.5 flex items-center justify-center transition-all duration-200
                bg-white/80 dark:bg-[#18191e]/90 hover:bg-white dark:hover:bg-[#22242a]
                border border-black/[0.06] dark:border-white/[0.08] hover:border-sky-500/40 dark:hover:border-sky-400/50
                shadow-sm hover:shadow-md hover:scale-105 active:scale-95 cursor-pointer
              "
            >
              <CachedLogo
                logoUrl={item.logoUrl}
                target={item.target}
                title={item.title}
                icon={item.icon}
                category={item.category}
                imgClassName="w-6 h-6 object-contain rounded-lg pointer-events-none group-hover:brightness-110 transition-transform"
                iconClassName="w-5 h-5 text-slate-600 dark:text-zinc-300 group-hover:text-sky-500 transition-colors"
              />

              {/* Hotkey small micro-badge */}
              {item.hotkey && (
                <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-1 rounded-full text-[9px] font-mono font-bold bg-sky-500 text-white flex items-center justify-center shadow-xs">
                  {item.hotkey}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
