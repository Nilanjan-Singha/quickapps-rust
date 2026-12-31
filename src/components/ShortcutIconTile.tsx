import React, { useState } from 'react';
import { ShortcutItem } from '../types';
import { CachedLogo } from './CachedLogo';
import { Edit3, Trash2, Pin, Check, Copy } from 'lucide-react';
import { playHapticSound } from '../services/electronService';

interface ShortcutIconTileProps {
  item: ShortcutItem;
  index: number;
  isSelected?: boolean;
  onLaunch: (item: ShortcutItem) => void;
  onEdit: (item: ShortcutItem) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onDragStart: (e: React.DragEvent, id: string) => void;
  onDragOver: (e: React.DragEvent, id: string) => void;
  onDrop: (e: React.DragEvent, id: string) => void;
  isDragging?: boolean;
}

export const ShortcutIconTile: React.FC<ShortcutIconTileProps> = React.memo(({
  item,
  isSelected,
  onLaunch,
  onEdit,
  onDelete,
  onTogglePin,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(item.target);
    setCopied(true);
    playHapticSound('click');
    setTimeout(() => {
      setCopied(false);
      setShowQuickMenu(false);
    }, 900);
  };

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, item.id)}
      onDragOver={(e) => onDragOver(e, item.id)}
      onDrop={(e) => onDrop(e, item.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        setShowQuickMenu((prev) => !prev);
        playHapticSound('click');
      }}
      onMouseEnter={() => {
        setIsHovered(true);
        playHapticSound('hover');
      }}
      onMouseLeave={() => {
        setIsHovered(false);
        setShowQuickMenu(false);
      }}
      className={`group relative z-10 hover:z-50 flex flex-col items-center justify-center select-none will-change-transform
        ${isDragging ? 'opacity-30 scale-90' : 'opacity-100'}
      `}
    >
      {/* Xed Specular Card Icon Button */}
      <button
        type="button"
        onClick={() => onLaunch(item)}
        title={`${item.title} (Right-click for options)`}
        className={`ed-card relative w-16 h-16 rounded-[18px] p-3 flex items-center justify-center transition-all duration-150 ease-out cursor-pointer
          hover:scale-[1.03] active:scale-[0.97]
          ${item.isPinned ? 'dark:bg-[#181818] ring-1 ring-white/15' : ''}
          ${isSelected ? 'ring-2 ring-white scale-105' : ''}
        `}
      >
        <CachedLogo
          logoUrl={item.logoUrl}
          target={item.target}
          title={item.title}
          icon={item.icon}
          category={item.category}
          imgClassName="w-full h-full object-contain rounded-xl pointer-events-none drop-shadow-xs group-hover:scale-105 transition-transform duration-150"
          iconClassName="w-7 h-7 text-slate-700 dark:text-white/90 group-hover:text-slate-900 dark:group-hover:text-white transition-colors"
        />

        {/* Hotkey Badge (Bottom Left) */}
        {item.hotkey && (
          <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded-md text-[9px] font-mono font-semibold bg-black/75 text-white/90">
            {item.hotkey}
          </span>
        )}

        {/* Pinned tiny indicator */}
        {item.isPinned && (
          <span className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full bg-white shadow-xs" />
        )}
      </button>

      {/* Mini Edit Action Pill (Top Right corner of the rounded card) */}
      <button
        type="button"
        title="Edit shortcut"
        onClick={(e) => {
          e.stopPropagation();
          onEdit(item);
        }}
        className={`absolute -top-1 -right-1 z-20 w-6 h-6 rounded-full bg-[#262626] hover:bg-[#333333] text-white/85 hover:text-white shadow-[0_4px_14px_rgba(0,0,0,0.5)] flex items-center justify-center transition-all duration-150 cursor-pointer
          ${isHovered && !showQuickMenu ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'}
        `}
      >
        <Edit3 className="w-3 h-3" />
      </button>

      {/* Right-click Quick Action Pill Menu */}
      {showQuickMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute -bottom-8 z-40 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-[#262626] text-white shadow-[0_4px_14px_rgba(0,0,0,0.55)] animate-in fade-in zoom-in-95 duration-100"
        >
          <button
            type="button"
            title={item.isPinned ? 'Unpin' : 'Pin'}
            onClick={() => {
              onTogglePin(item.id);
              setShowQuickMenu(false);
            }}
            className={`p-1 rounded-full hover:bg-white/15 transition-colors ${
              item.isPinned ? 'bg-white text-black' : 'text-white/80'
            }`}
          >
            <Pin className={`w-3 h-3 ${item.isPinned ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            title="Copy target"
            onClick={handleCopy}
            className="p-1 rounded-full text-white/80 hover:bg-white/15 transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>
          <button
            type="button"
            title="Edit"
            onClick={() => {
              setShowQuickMenu(false);
              onEdit(item);
            }}
            className="p-1 rounded-full text-white/80 hover:bg-white/15 transition-colors"
          >
            <Edit3 className="w-3 h-3" />
          </button>
          <button
            type="button"
            title="Delete"
            onClick={() => {
              setShowQuickMenu(false);
              onDelete(item.id);
            }}
            className="p-1 rounded-full text-[#ff6b6b] hover:bg-[#ff6b6b]/20 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Quick Pill Tooltip on Hover */}
      {!showQuickMenu && (
        <div
          className={`pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-black text-[10px] font-semibold tracking-tight whitespace-nowrap shadow-lg transition-all duration-150
            ${isHovered || isSelected ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'}
          `}
        >
          {item.title}
        </div>
      )}
    </div>
  );
});
