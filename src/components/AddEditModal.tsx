import React, { useState, useEffect } from 'react';
import { ShortcutCategory, ShortcutItem } from '../types';
import { X, Globe, Laptop, Folder, Sparkles, Check } from 'lucide-react';
import { playHapticSound } from '../services/electronService';

interface AddEditModalProps {
  isOpen: boolean;
  initialItem?: ShortcutItem | null;
  initialCategory?: ShortcutCategory;
  onClose: () => void;
  onSave: (item: Omit<ShortcutItem, 'id' | 'launchCount' | 'lastLaunched'> & { id?: string }) => void;
  onDelete?: (id: string) => void;
}

const PRESET_ICONS = [
  'code-xml', 'terminal', 'globe', 'folder', 'folder-git', 'figma',
  'music', 'message-square', 'book-open', 'sparkles', 'file-text',
  'file-code', 'download', 'image', 'cpu', 'check-square',
];

export const AddEditModal: React.FC<AddEditModalProps> = ({
  isOpen,
  initialItem,
  initialCategory = 'apps',
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ShortcutCategory>(initialCategory);
  const [target, setTarget] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [hotkey, setHotkey] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [icon, setIcon] = useState('globe');

  useEffect(() => {
    if (initialItem) {
      setTitle(initialItem.title || '');
      setCategory(initialItem.category || 'apps');
      setTarget(initialItem.target || '');
      setSubtitle(initialItem.subtitle || '');
      setHotkey(initialItem.hotkey || '');
      setTagsInput(Array.isArray(initialItem.tags) ? initialItem.tags.join(', ') : '');
      setIcon(initialItem.icon || 'globe');
    } else {
      setTitle('');
      setCategory(initialCategory);
      setTarget('');
      setSubtitle('');
      setHotkey('');
      setTagsInput('');
      setIcon(initialCategory === 'apps' ? 'code-xml' : initialCategory === 'websites' ? 'globe' : 'folder');
    }
  }, [initialItem, initialCategory, isOpen]);

  // Auto-detect category and title from target input
  const handleTargetChange = (val: string) => {
    setTarget(val);

    // If new item, auto-infer category & title if empty
    if (!initialItem) {
      if (val.startsWith('http://') || val.startsWith('https://') || val.includes('.com') || val.includes('.org') || val.includes('.io') || val.includes('.dev')) {
        setCategory('websites');
        try {
          const url = val.startsWith('http') ? new URL(val) : new URL(`https://${val}`);
          if (!title) {
            const host = url.hostname.replace(/^www\./, '');
            setTitle(host.charAt(0).toUpperCase() + host.slice(1));
          }
          if (!subtitle) setSubtitle(url.hostname);
        } catch {
          // ignore parsing error during typing
        }
      } else if (val.startsWith('~/') || val.startsWith('/') || val.includes('\\') || val.includes('.')) {
        setCategory('files');
        const filename = val.split('/').pop() || val;
        if (!title && filename) setTitle(filename);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !target.trim()) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    onSave({
      id: initialItem?.id,
      title: title.trim(),
      category,
      target: target.trim(),
      subtitle: subtitle.trim() || undefined,
      hotkey: hotkey.trim() || undefined,
      icon,
      tags,
    });

    playHapticSound('launch');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#151619] border border-black/10 dark:border-white/10 shadow-2xl p-5 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
          <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
            {initialItem ? 'Edit Shortcut' : 'Add Quick Shortcut'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {/* Category Tabs */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
              Category
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.04]">
              <button
                type="button"
                onClick={() => {
                  setCategory('apps');
                  setIcon('code-xml');
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                  category === 'apps'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>Apps</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCategory('websites');
                  setIcon('globe');
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                  category === 'websites'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Websites</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCategory('files');
                  setIcon('folder');
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                  category === 'files'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Files</span>
              </button>
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={category === 'apps' ? 'e.g. VS Code' : category === 'websites' ? 'e.g. GitHub' : 'e.g. Projects Folder'}
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>

          {/* Target (URL, Command, Path) */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
              {category === 'websites' ? 'URL' : category === 'apps' ? 'App Command or Binary' : 'File or Directory Path'}
            </label>
            <input
              type="text"
              required
              value={target}
              onChange={(e) => handleTargetChange(e.target.value)}
              placeholder={
                category === 'websites'
                  ? 'https://github.com'
                  : category === 'apps'
                  ? 'code or spotify or /usr/bin/slack'
                  : '~/Developer/Projects or ~/.zshrc'
              }
              className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>

          {/* Subtitle / Notes */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
              Subtitle (Optional)
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Daily repos & pull requests"
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>

          {/* Hotkey & Tags Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                Quick Hotkey
              </label>
              <input
                type="text"
                maxLength={4}
                value={hotkey}
                onChange={(e) => setHotkey(e.target.value.toLowerCase())}
                placeholder="e.g. 1 or g"
                className="w-full px-3 py-2 text-xs font-mono text-center rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="work, dev, tools"
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Icon Presets */}
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1.5">
              Icon Preset
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto p-1.5 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              {PRESET_ICONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setIcon(p)}
                  className={`px-2 py-1 text-[11px] rounded-lg transition-colors capitalize ${
                    icon === p
                      ? 'bg-sky-500 text-white font-medium shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {p.replace('-', ' ')}
                </button>
              ))}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
            {initialItem && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(initialItem.id);
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-medium text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded-xl transition-colors"
              >
                Delete
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-xl shadow-sm transition-colors"
              >
                {initialItem ? 'Save Changes' : 'Create Shortcut'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
