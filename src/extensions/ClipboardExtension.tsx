import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Clipboard,
  Copy,
  Check,
  Pin,
  Trash2,
  Search,
  Image as ImageIcon,
  Link2,
  FileText,
  Code2,
  Folder,
  RefreshCw,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { ClipboardEntry, ClipboardItemKind } from '../types';
import { ExtensionComponentProps } from './types';
import {
  getClipboardItems,
  captureClipboardNow,
  copyClipboardItem,
  togglePinClipboardItem,
  deleteClipboardItem,
  clearClipboardItems,
  subscribeClipboardUpdates,
  openExternalLink,
} from '../services/electronService';

type FilterTab = 'all' | 'pinned' | ClipboardItemKind;

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export const ClipboardExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [items, setItems] = useState<ClipboardEntry[]>([]);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadHistory = useCallback(async (forceCapture = false) => {
    const list = forceCapture ? await captureClipboardNow() : await getClipboardItems();
    setItems(list);
  }, []);

  useEffect(() => {
    void loadHistory(true);
    const unsubscribe = subscribeClipboardUpdates((updated: ClipboardEntry[]) => {
      setItems(updated);
    });
    const handleFocus = () => {
      void loadHistory(true);
    };
    window.addEventListener('focus', handleFocus);
    const timer = setInterval(() => {
      void loadHistory(false);
    }, 1500);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', handleFocus);
      clearInterval(timer);
    };
  }, [loadHistory]);

  const handleCopyItem = async (entry: ClipboardEntry) => {
    const res = await copyClipboardItem(entry.id);
    if (res.success) {
      setItems(res.items);
      setCopiedId(entry.id);
      setStatusMessage('Copied to system clipboard');
      setTimeout(() => {
        setCopiedId((prev) => (prev === entry.id ? null : prev));
        setStatusMessage(null);
      }, 1800);
    } else {
      setStatusMessage(res.message || 'Failed to copy to clipboard');
      setTimeout(() => setStatusMessage(null), 2000);
    }
  };

  const handleTogglePin = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = await togglePinClipboardItem(id);
    setItems(updated);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = await deleteClipboardItem(id);
    setItems(updated);
  };

  const handleClearUnpinned = async () => {
    const updated = await clearClipboardItems(true);
    setItems(updated);
    setStatusMessage('Cleared unpinned history');
    setTimeout(() => setStatusMessage(null), 1800);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeTab === 'pinned' && !item.pinned) return false;
      if (activeTab !== 'all' && activeTab !== 'pinned' && item.kind !== activeTab) return false;
      if (!q) return true;
      return (
        item.preview.toLowerCase().includes(q) ||
        (item.text && item.text.toLowerCase().includes(q)) ||
        item.kind.toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, searchQuery]);

  const counts = useMemo(() => {
    return {
      all: items.length,
      pinned: items.filter((i) => i.pinned).length,
      text: items.filter((i) => i.kind === 'text').length,
      link: items.filter((i) => i.kind === 'link').length,
      image: items.filter((i) => i.kind === 'image').length,
      code: items.filter((i) => i.kind === 'code').length,
      color: items.filter((i) => i.kind === 'color').length,
      files: items.filter((i) => i.kind === 'files').length,
    };
  }, [items]);

  const renderKindBadge = (entry: ClipboardEntry) => {
    switch (entry.kind) {
      case 'image':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/25">
            <ImageIcon className="w-2.5 h-2.5" />
            {entry.width && entry.height ? `${entry.width}×${entry.height}` : 'Image'}
          </span>
        );
      case 'link':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/25">
            <Link2 className="w-2.5 h-2.5" />
            Link
          </span>
        );
      case 'code':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
            <Code2 className="w-2.5 h-2.5" />
            Code
          </span>
        );
      case 'color':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/30"
              style={{ backgroundColor: entry.colorHex || entry.text }}
            />
            {entry.colorHex || 'Color'}
          </span>
        );
      case 'files':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
            <Folder className="w-2.5 h-2.5" />
            {entry.filePaths?.length || 1} File(s)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-zinc-500/15 text-zinc-300 border border-zinc-500/25">
            <FileText className="w-2.5 h-2.5" />
            Text
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Single-line compact navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            title="Back"
            className="ed-icon-btn"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <Clipboard className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Clipboard
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
            {items.length}/250
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadHistory(true);
              setStatusMessage('Clipboard synced');
              setTimeout(() => setStatusMessage(null), 1400);
            }}
            title="Sync & Refresh clipboard history"
            className="ed-icon-btn"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleClearUnpinned()}
            title="Clear unpinned items"
            className="ed-icon-btn hover:!text-rose-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Search + Smart Deduplication Indicator */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-3 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search text, links, colors, images..."
            className="ed-search-input !pl-8 !pr-3 !py-1.5 !text-xs"
          />
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'pinned', label: 'Pinned', count: counts.pinned },
              { id: 'text', label: 'Text', count: counts.text },
              { id: 'link', label: 'Links', count: counts.link },
              { id: 'image', label: 'Images', count: counts.image },
              { id: 'code', label: 'Code', count: counts.code },
              { id: 'color', label: 'Colors', count: counts.color },
              { id: 'files', label: 'Files', count: counts.files },
            ] as { id: FilterTab; label: string; count: number }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all shrink-0 flex items-center gap-1 ${
                activeTab === tab.id
                  ? 'bg-[#262626] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span className="text-[9px] font-mono opacity-60">{tab.count}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div className="mx-2.5 mb-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium flex items-center justify-between">
          <span>{statusMessage}</span>
          <Sparkles className="w-3 h-3" />
        </div>
      )}

      {/* Content area */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 pb-2.5 space-y-1.5">
        {filteredItems.length === 0 ? (
          <div className="ed-card p-5 text-center my-4 space-y-2">
            <Clipboard className="w-7 h-7 text-amber-400/70 mx-auto" />
            <div className="text-xs font-semibold text-zinc-200">
              No clipboard items match
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Auto-detects text, links, images, code, hex colors, and files in real time (stores up to 250 items with smart duplicate promotion).
            </p>
          </div>
        ) : (
          <div className={isCentered ? 'grid grid-cols-2 gap-2' : 'space-y-1.5'}>
            {filteredItems.map((entry) => {
              const isCopied = copiedId === entry.id;
              return (
                <div
                  key={entry.id}
                  onClick={() => void handleCopyItem(entry)}
                  className="ed-card p-2.5 cursor-pointer group transition-all hover:border-white/15"
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {renderKindBadge(entry)}
                      {entry.copyCount > 1 && (
                        <span
                          title={`Smart duplicate handled: copied ${entry.copyCount} times`}
                          className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        >
                          ×{entry.copyCount}
                        </span>
                      )}
                      <span className="text-[9px] font-mono text-zinc-500 truncate">
                        {formatRelativeTime(entry.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {entry.kind === 'link' && entry.text && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openExternalLink(entry.text!);
                          }}
                          title="Open URL"
                          className="p-1 rounded-full text-zinc-400 hover:text-sky-300 hover:bg-white/10"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => void handleTogglePin(e, entry.id)}
                        title={entry.pinned ? 'Unpin item' : 'Pin item'}
                        className={`p-1 rounded-full transition-colors ${
                          entry.pinned
                            ? 'text-amber-400 bg-amber-500/15'
                            : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/10'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => void handleDelete(e, entry.id)}
                        title="Remove from history"
                        className="p-1 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-white/10"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <span
                        className={`p-1 rounded-full ${
                          isCopied ? 'text-emerald-400 bg-emerald-500/15' : 'text-zinc-400 group-hover:text-white'
                        }`}
                      >
                        {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </span>
                    </div>
                  </div>

                  {/* Entry body */}
                  {entry.kind === 'image' && entry.imageDataUrl ? (
                    <div className="rounded-xl overflow-hidden bg-black/50 border border-white/10 max-h-36 flex items-center justify-center">
                      <img
                        src={entry.imageDataUrl}
                        alt={entry.preview}
                        className="max-h-36 w-auto object-contain"
                      />
                    </div>
                  ) : entry.kind === 'color' ? (
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-7 h-7 rounded-lg border border-white/20 shrink-0 shadow-inner"
                        style={{ backgroundColor: entry.colorHex || entry.text }}
                      />
                      <span className="text-xs font-mono font-semibold text-zinc-100 truncate">
                        {entry.text}
                      </span>
                    </div>
                  ) : (
                    <p
                      className={`text-[11px] leading-relaxed line-clamp-3 break-all ${
                        entry.kind === 'code'
                          ? 'font-mono text-amber-100/90 bg-black/40 px-2 py-1.5 rounded-lg border border-white/5'
                          : entry.kind === 'link'
                            ? 'text-sky-300 underline decoration-sky-500/40'
                            : 'text-zinc-200'
                      }`}
                    >
                      {entry.text || entry.preview}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};


export default ClipboardExtension;
