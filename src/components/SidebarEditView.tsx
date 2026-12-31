import React, { useState, useEffect } from 'react';
import { ShortcutCategory, ShortcutItem } from '../types';
import { CachedLogo } from './CachedLogo';
import { extractUrlMetadata } from '../services/metadataService';
import {
  ArrowLeft,
  Globe,
  Laptop,
  Folder,
  FolderOpen,
  FileText,
  Trash2,
  Pin,
  Check,
} from 'lucide-react';
import {
  playHapticSound,
  pickSystemFile,
  pickSystemFolder,
} from '../services/electronService';

interface SidebarEditViewProps {
  item: ShortcutItem;
  onBack: () => void;
  onSave: (
    id: string,
    updated: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'>
  ) => void;
  onDelete: (id: string) => void;
}

const PRESET_ICONS = [
  'globe',
  'laptop',
  'code-xml',
  'terminal',
  'folder',
  'file-text',
  'music',
  'message-square',
  'cpu',
  'sparkles',
];

export const SidebarEditView: React.FC<SidebarEditViewProps> = ({
  item,
  onBack,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState(item?.title || '');
  const [category, setCategory] = useState<ShortcutCategory>(item?.category || 'apps');
  const [target, setTarget] = useState(item?.target || '');
  const [hotkey, setHotkey] = useState(item?.hotkey || '');
  const [icon, setIcon] = useState(item?.icon || 'globe');
  const [isPinned, setIsPinned] = useState(Boolean(item?.isPinned));

  useEffect(() => {
    if (!item) return;
    setTitle(item.title || '');
    setCategory(item.category || 'apps');
    setTarget(item.target || '');
    setHotkey(item.hotkey || '');
    setIcon(item.icon || 'globe');
    setIsPinned(Boolean(item.isPinned));
  }, [item]);

  const previewLogoUrl =
    category === 'websites' && target.trim()
      ? extractUrlMetadata(target.trim()).logoUrl
      : target === item?.target
        ? item?.logoUrl
        : undefined;

  const handleBrowseFile = async () => {
    const res = await pickSystemFile();
    if (!res.canceled && res.filePaths.length > 0) {
      const picked = res.filePaths[0];
      setTarget(picked);
      if (!title.trim()) {
        setTitle(res.names[0] || picked.split(/[/\\]/).pop() || 'File');
      }
      playHapticSound('click');
    }
  };

  const handleBrowseFolder = async () => {
    const res = await pickSystemFolder();
    if (!res.canceled && res.filePaths.length > 0) {
      const picked = res.filePaths[0];
      setTarget(picked);
      if (!title.trim()) {
        setTitle(res.names[0] || picked.split(/[/\\]/).pop() || 'Folder');
      }
      playHapticSound('click');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !target.trim()) return;

    const cleanTarget = target.trim();
    let nextLogoUrl = item?.logoUrl;
    if (category === 'websites') {
      nextLogoUrl = extractUrlMetadata(cleanTarget).logoUrl;
    } else if (cleanTarget !== item?.target) {
      nextLogoUrl = undefined;
    }

    onSave(item.id, {
      title: title.trim(),
      category,
      target: cleanTarget,
      subtitle: item?.subtitle,
      logoUrl: nextLogoUrl,
      icon,
      hotkey: hotkey.trim().toLowerCase() || undefined,
      tags: Array.isArray(item?.tags) ? item.tags : [],
      isPinned,
    });

    playHapticSound('launch');
    onBack();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col h-full overflow-hidden text-xs select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          title="Back"
          className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="font-semibold text-xs">Edit Shortcut</span>
        </button>

        <button
          type="button"
          title="Delete shortcut"
          onClick={() => {
            onDelete(item.id);
            onBack();
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Live Preview Card */}
        <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] flex items-center justify-center shrink-0 overflow-hidden p-1.5">
              <CachedLogo
                logoUrl={previewLogoUrl}
                target={target || item.target}
                title={title || item.title}
                icon={icon}
                category={category}
                imgClassName="w-full h-full object-contain rounded-lg pointer-events-none"
                iconClassName="w-5 h-5 text-slate-700 dark:text-zinc-200"
              />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {title.trim() || 'Untitled'}
              </div>
              <div className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 truncate max-w-[130px]">
                {target.trim() || 'No target'}
              </div>
            </div>
          </div>

          <button
            type="button"
            title={isPinned ? 'Pinned' : 'Pin shortcut'}
            onClick={() => {
              setIsPinned((prev) => !prev);
              playHapticSound('click');
            }}
            className={`p-2 rounded-xl border transition-all shrink-0 cursor-pointer ${
              isPinned
                ? 'bg-amber-500/15 text-amber-500 border-amber-500/25'
                : 'bg-slate-100 dark:bg-zinc-800 text-slate-400 dark:text-zinc-400 border-transparent hover:text-slate-700 dark:hover:text-zinc-200'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Category Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
          {(
            [
              { id: 'apps', label: 'Apps', Icon: Laptop, defaultIcon: 'laptop' },
              { id: 'websites', label: 'Web', Icon: Globe, defaultIcon: 'globe' },
              { id: 'files', label: 'Files', Icon: Folder, defaultIcon: 'folder' },
            ] as const
          ).map(({ id, label, Icon, defaultIcon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setCategory(id);
                setIcon(defaultIcon);
                playHapticSound('click');
              }}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                category === id
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Title */}
        <div>
          <label className="block text-[10px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
            Name
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Shortcut name"
            className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:focus:ring-zinc-600"
          />
        </div>

        {/* Target */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-medium text-slate-500 dark:text-zinc-400">
              {category === 'websites' ? 'URL' : category === 'apps' ? 'App Path / Command' : 'File / Folder Path'}
            </label>
            {category !== 'websites' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Browse File"
                  onClick={handleBrowseFile}
                  className="p-1 rounded-md text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                </button>
                {category === 'files' && (
                  <button
                    type="button"
                    title="Browse Folder"
                    onClick={handleBrowseFolder}
                    className="p-1 rounded-md text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
          <input
            type="text"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={
              category === 'websites'
                ? 'https://example.com'
                : 'C:\\Path\\To\\App.exe'
            }
            className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:focus:ring-zinc-600"
          />
        </div>

        {/* Hotkey */}
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/70 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">
            Quick Hotkey
          </span>
          <input
            type="text"
            maxLength={2}
            value={hotkey}
            onChange={(e) => setHotkey(e.target.value.toLowerCase())}
            placeholder="Key"
            className="w-14 px-2 py-1 text-xs font-mono text-center rounded-lg bg-slate-100 dark:bg-zinc-800 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 focus:outline-none"
          />
        </div>

        {/* Fallback Icon Selector */}
        <div>
          <label className="block text-[10px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
            Fallback Icon
          </label>
          <div className="flex flex-wrap gap-1">
            {PRESET_ICONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setIcon(preset);
                  playHapticSound('click');
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-medium capitalize transition-colors cursor-pointer ${
                  icon === preset
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                    : 'bg-slate-100 dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-800'
                }`}
              >
                {preset.replace('-', ' ')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0 flex items-center gap-2 bg-black/[0.02] dark:bg-white/[0.02]">
        <button
          type="button"
          onClick={onBack}
          className="flex-1 py-1.5 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-black dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white shadow-xs transition-all active:scale-95 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>
      </div>
    </form>
  );
};
