import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  Clipboard,
  Copy,
  Check,
  Trash2,
  X,
  Maximize2,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound, readBinaryFile } from '../services/electronService';

type MoodTag = 'all' | 'ui' | 'colors' | 'refs';

interface MoodItem {
  id: string;
  type: 'image' | 'color' | 'note';
  value: string; // Data URL, image URL, hex color, or inspiration snippet
  label: string;
  tag: Exclude<MoodTag, 'all'>;
  createdAt: number;
}

const STORAGE_KEY = 'quickapps_ext_mooddrop_v1';
const MOODDROP_CHANNEL = 'quickapps_mooddrop_v1';

const DEFAULT_MOODS: MoodItem[] = [
  {
    id: 'm-1',
    type: 'color',
    value: '#0F172A',
    label: 'Obsidian Glass',
    tag: 'colors',
    createdAt: Date.now() - 7200000,
  },
  {
    id: 'm-2',
    type: 'color',
    value: '#38BDF8',
    label: 'Electric Sky',
    tag: 'colors',
    createdAt: Date.now() - 3600000,
  },
  {
    id: 'm-3',
    type: 'note',
    value: 'Monochrome translucent dock with 24px corner radius & zero-scrollbar header',
    label: 'UI Direction',
    tag: 'ui',
    createdAt: Date.now() - 1800000,
  },
];

export const MoodDropExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
  initialDroppedPayload,
}) => {
  const [items, setItems] = useState<MoodItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_MOODS;
  });

  const [activeTag, setActiveTag] = useState<MoodTag>('all');
  const [quickInput, setQuickInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<MoodItem | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
    try {
      const ch = new BroadcastChannel(MOODDROP_CHANNEL);
      ch.postMessage({ type: 'SYNC', items });
      ch.close();
    } catch {
      // ignore
    }
  }, [items]);

  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(MOODDROP_CHANNEL);
      ch.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && Array.isArray(event.data.items)) {
          setItems(event.data.items);
        }
      };
    } catch {
      // ignore
    }
    return () => ch?.close();
  }, []);

  const addMoodItem = (
    type: 'image' | 'color' | 'note',
    value: string,
    label: string,
    tag?: Exclude<MoodTag, 'all'>
  ) => {
    const resolvedTag: Exclude<MoodTag, 'all'> =
      tag || (type === 'color' ? 'colors' : type === 'image' ? 'ui' : 'refs');
    const newItem: MoodItem = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      value,
      label,
      tag: resolvedTag,
      createdAt: Date.now(),
    };
    setItems((prev) => [newItem, ...prev]);
    playHapticSound('drop');
  };

  useEffect(() => {
    if (!initialDroppedPayload) return;
    const loadDropped = async () => {
      if (initialDroppedPayload.files && initialDroppedPayload.files.length > 0) {
        for (const filePath of initialDroppedPayload.files) {
          const ext = (filePath.split('.').pop() || '').toLowerCase();
          if (!['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'avif'].includes(ext)) continue;
          const bytes = await readBinaryFile(filePath);
          if (!bytes) continue;
          const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
          const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
          const dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
          if (dataUrl) {
            const label = (filePath.split(/[/\\]/).pop() || 'Image').replace(/\.[^.]+$/, '');
            addMoodItem('image', dataUrl, label, 'ui');
          }
        }
      } else if (initialDroppedPayload.text) {
        const txt = initialDroppedPayload.text.trim();
        if (/^#[0-9a-f]{3,8}$/i.test(txt)) {
          addMoodItem('color', txt, txt.toUpperCase(), 'colors');
        } else if (txt) {
          addMoodItem('note', txt, 'Dropped Snippet', 'refs');
        }
      }
    };
    void loadDropped();
  }, [initialDroppedPayload?.timestamp]);

  const readImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        addMoodItem('image', dataUrl, file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        if (file.type.startsWith('image/')) {
          readImageFile(file);
        }
      }
      return;
    }

    const text =
      e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (text) {
      handleQuickSubmitText(text.trim());
    }
  };

  const handleQuickSubmitText = (raw: string) => {
    if (!raw) return;
    const hexMatch = raw.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (hexMatch) {
      addMoodItem('color', raw.toUpperCase(), raw.toUpperCase(), 'colors');
      return;
    }
    if (/^https?:\/\/.+\.(png|jpe?g|gif|webp|svg)/i.test(raw) || raw.startsWith('data:image/')) {
      addMoodItem('image', raw, 'Visual Ref', 'ui');
      return;
    }
    addMoodItem(
      'note',
      raw,
      raw.slice(0, 22),
      activeTag === 'all' ? 'refs' : activeTag
    );
  };

  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.read) {
        const clipItems = await navigator.clipboard.read();
        for (const clipItem of clipItems) {
          const imageType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await clipItem.getType(imageType);
            const file = new File([blob], `Clipboard_${Date.now()}.png`, { type: imageType });
            readImageFile(file);
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        handleQuickSubmitText(text.trim());
      }
    } catch {
      // ignore
    }
  };

  const filteredItems = useMemo(() => {
    if (activeTag === 'all') return items;
    return items.filter((i) => i.tag === activeTag);
  }, [items, activeTag]);

  const handleCopy = (item: MoodItem) => {
    void navigator.clipboard.writeText(item.value);
    setCopiedId(item.id);
    playHapticSound('click');
    setTimeout(() => setCopiedId(null), 1100);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">MoodDrop</span>
        </button>

        <button
          type="button"
          title="Paste image, hex color, or note from Clipboard"
          onClick={handlePasteClipboard}
          className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
        >
          <Clipboard className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Content */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5"
      >
        {/* Quick Capture Input (#Hex, Image URL, or Drop) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!quickInput.trim()) return;
            handleQuickSubmitText(quickInput.trim());
            setQuickInput('');
          }}
          className={`flex items-center gap-1.5 p-1 rounded-xl border transition-colors ${
            isDragOver
              ? 'border-pink-500 bg-pink-500/10'
              : 'border-black/[0.05] dark:border-white/[0.07] bg-slate-100/90 dark:bg-zinc-900'
          }`}
        >
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Drop image, #HEX, or note..."
            className="flex-1 min-w-0 px-2 py-1 text-xs bg-transparent text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            title="Capture"
            disabled={!quickInput.trim()}
            className="p-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>

        {/* Filter Tags */}
        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-900/80">
          {(['all', 'ui', 'colors', 'refs'] as MoodTag[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTag(t)}
              className={`py-1 rounded-md text-[10px] font-semibold uppercase transition-colors cursor-pointer ${
                activeTag === t
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Fullscreen Expand / Modal Lightbox Preview */}
        {previewItem && (
          <div className="fixed inset-0 z-50 flex flex-col bg-slate-50/98 dark:bg-[#0b0c10]/98 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111216] shrink-0">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/10 font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{isCentered ? 'Back to MoodDrop' : 'Close'}</span>
              </button>
              <span className="font-semibold text-xs text-slate-800 dark:text-zinc-100 truncate">
                {previewItem.label}
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-6 flex items-center justify-center">
              {previewItem.type === 'image' && (
                <img
                  src={previewItem.value}
                  alt={previewItem.label}
                  className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10"
                />
              )}
              {previewItem.type === 'color' && (
                <div
                  className="w-full max-w-md h-56 rounded-3xl border border-black/10 dark:border-white/10 flex items-center justify-center font-mono text-xl font-bold text-white shadow-2xl"
                  style={{ backgroundColor: previewItem.value }}
                >
                  {previewItem.value}
                </div>
              )}
              {previewItem.type === 'note' && (
                <div className="max-w-xl p-6 rounded-2xl bg-white dark:bg-[#14151a] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-zinc-100 leading-relaxed shadow-xl">
                  {previewItem.value}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mood Grid */}
        <div className={isCentered ? 'grid grid-cols-3 gap-3' : 'grid grid-cols-2 gap-2'}>
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="group relative rounded-2xl overflow-hidden bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] shadow-xs flex flex-col justify-between"
            >
              {item.type === 'image' ? (
                <div
                  onClick={() => setPreviewItem(item)}
                  className={`${isCentered ? 'h-48' : 'h-24'} w-full bg-slate-100 dark:bg-zinc-800 overflow-hidden cursor-pointer`}
                >
                  <img
                    src={item.value}
                    alt={item.label}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
              ) : item.type === 'color' ? (
                <div
                  onClick={() => handleCopy(item)}
                  style={{ backgroundColor: item.value }}
                  title={`Click to copy ${item.value}`}
                  className="h-20 w-full cursor-pointer flex items-end p-2"
                >
                  <span className="px-1.5 py-0.5 rounded bg-black/55 text-white font-mono text-[10px] font-bold backdrop-blur-xs">
                    {item.value}
                  </span>
                </div>
              ) : (
                <div
                  onClick={() => setPreviewItem(item)}
                  className="p-2.5 h-20 overflow-hidden text-[11px] text-slate-700 dark:text-zinc-200 font-medium leading-snug cursor-pointer"
                >
                  {item.value}
                </div>
              )}

              <div className="flex items-center justify-between px-2 py-1.5 border-t border-black/[0.04] dark:border-white/[0.05]">
                <span className="text-[10px] font-medium text-slate-500 dark:text-zinc-400 truncate">
                  {item.label}
                </span>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Preview"
                    onClick={() => setPreviewItem(item)}
                    className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <Maximize2 className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    title="Copy"
                    onClick={() => handleCopy(item)}
                    className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-2.5 h-2.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => {
                      setItems((prev) => prev.filter((x) => x.id !== item.id));
                      playHapticSound('click');
                    }}
                    className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MoodDropExtension;
