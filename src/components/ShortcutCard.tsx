import React, { useState } from 'react';
import { ShortcutItem } from '../types';
import { CachedLogo } from './CachedLogo';
import {
  GripVertical,
  Edit3,
  Trash2,
  Copy,
  Check,
  Pin,
} from 'lucide-react';
import { playHapticSound } from '../services/electronService';

interface ShortcutCardProps {
  item: ShortcutItem;
  index: number;
  onLaunch: (item: ShortcutItem) => void;
  onEdit: (item: ShortcutItem) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onDragStart: (e: React.DragEvent, index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (e: React.DragEvent, index: number) => void;
  isDragging?: boolean;
}

function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return 'never';
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / (1000 * 60));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export const ShortcutCard: React.FC<ShortcutCardProps> = React.memo(({
  item,
  index,
  onLaunch,
  onEdit,
  onDelete,
  onTogglePin,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
}) => {
  const [copied, setCopied] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(item.target);
    setCopied(true);
    playHapticSound('click');
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={(e) => onDrop(e, index)}
      onMouseEnter={() => {
        setIsHovered(true);
        playHapticSound('hover');
      }}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => onLaunch(item)}
      className={`group relative w-full cursor-pointer rounded-2xl p-3 transition-all duration-150 select-none
        ${isDragging ? 'opacity-40 scale-95 border-dashed border-amber-500/40' : 'opacity-100'}
        bg-white/70 dark:bg-[#16171a]/90
        hover:bg-white dark:hover:bg-[#1e2025]
        border border-black/[0.04] dark:border-white/[0.06]
        hover:border-black/[0.08] dark:hover:border-white/[0.12]
        shadow-[0_2px_8px_rgba(0,0,0,0.02)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.4)]
        hover:shadow-[0_6px_20px_rgba(0,0,0,0.06)] dark:hover:shadow-[0_6px_24px_rgba(0,0,0,0.55)]
        active:scale-[0.985]
      `}
    >
      <div className="flex items-start gap-3">
        {/* Left: High-Res Logo / Favicon */}
        <div className="relative shrink-0 w-9 h-9 rounded-xl p-1.5 flex items-center justify-center bg-slate-100 dark:bg-zinc-800/90 border border-black/[0.04] dark:border-white/[0.06] group-hover:scale-105 transition-transform">
          <CachedLogo
            logoUrl={item.logoUrl}
            target={item.target}
            title={item.title}
            icon={item.icon}
            category={item.category}
            imgClassName="w-full h-full object-contain rounded-lg pointer-events-none"
            iconClassName="w-5 h-5 text-slate-600 dark:text-zinc-300 group-hover:text-sky-500 transition-colors"
          />

          {item.hotkey && (
            <kbd className="absolute -bottom-1 -right-1 px-1 py-0.2 text-[9px] font-mono font-bold rounded bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200 shadow-xs border border-white/20">
              {item.hotkey}
            </kbd>
          )}
        </div>

        {/* Center: Title & Subtitle */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <h3 className="text-[13px] font-semibold text-slate-900 dark:text-zinc-100 tracking-tight truncate group-hover:text-sky-600 dark:group-hover:text-sky-300 transition-colors">
              {item.title}
            </h3>
            <span className="shrink-0 text-[10px] text-slate-400 dark:text-zinc-400 font-mono">
              {formatRelativeTime(item.lastLaunched)}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">
            {item.subtitle || (item.category === 'websites' ? 'Quick Web Shortcut' : item.target)}
          </p>

          {/* Meta row: clean unboxed metadata */}
          <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-zinc-400 mt-1.5 pt-1 border-t border-black/[0.03] dark:border-white/[0.04]">
            <div className="flex items-center gap-1.5 truncate">
              <span className="capitalize">{item.category}</span>
              {item.launchCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">x{item.launchCount}</span>
                </>
              )}
            </div>

            {/* Quick Action Icons */}
            <div
              className={`flex items-center gap-1 transition-opacity duration-150 ${
                isHovered ? 'opacity-100' : 'opacity-0 md:group-hover:opacity-100'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="Copy target"
                onClick={handleCopy}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              </button>

              <button
                type="button"
                title={item.isPinned ? 'Unpin' : 'Pin to top'}
                onClick={() => onTogglePin(item.id)}
                className={`p-1 rounded-md transition-colors ${
                  item.isPinned
                    ? 'text-amber-500 bg-amber-500/10'
                    : 'text-slate-400 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Pin className={`w-3 h-3 ${item.isPinned ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                title="Edit"
                onClick={() => onEdit(item)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Edit3 className="w-3 h-3" />
              </button>

              <button
                type="button"
                title="Delete"
                onClick={() => onDelete(item.id)}
                className="p-1 rounded-md text-slate-400 hover:text-rose-500 dark:text-zinc-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
              </button>

              <div
                title="Drag to reorder"
                className="p-1 text-slate-300 hover:text-slate-600 dark:text-zinc-600 dark:hover:text-zinc-300 cursor-grab active:cursor-grabbing"
              >
                <GripVertical className="w-3 h-3" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
