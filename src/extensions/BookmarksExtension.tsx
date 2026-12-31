import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Download,
  Upload,
  Bookmark,
  BookOpen,
  Archive,
  Link2,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Search,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  bookmarkCheckLinks,
  bookmarkFetchSnapshot,
  bookmarkImportBrowser,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

interface BookmarkItem {
  id: string;
  url: string;
  title: string;
  description?: string;
  ogImage?: string;
  snapshotText?: string;
  tags: string[];
  isRead: boolean;
  isArchived: boolean;
  linkStatus?: 'alive' | 'dead';
  addedAt: number;
}

type BookmarkFilter = 'all' | 'unread' | 'archived';

export const BookmarksExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  initialDroppedPayload,
}) => {
  const [items, setItems] = useState<BookmarkItem[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('quickapps_bookmarks_v1') || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.map((it: any, idx: number) => ({
        id: it.id || `bm-${idx}-${Date.now()}`,
        url: String(it.url || ''),
        title: String(it.title || it.url || 'Untitled'),
        description: it.description,
        ogImage: it.ogImage,
        snapshotText: it.snapshotText,
        tags: Array.isArray(it.tags) ? it.tags : [],
        isRead: Boolean(it.isRead),
        isArchived: Boolean(it.isArchived),
        linkStatus: it.linkStatus,
        addedAt: Number(it.addedAt || Date.now()),
      }));
    } catch {
      return [];
    }
  });

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<BookmarkFilter>('all');
  const [isAdding, setIsAdding] = useState(false);
  const [isCheckingLinks, setIsCheckingLinks] = useState(false);
  const [isImportingBrowser, setIsImportingBrowser] = useState(false);
  const [readerItem, setReaderItem] = useState<BookmarkItem | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    localStorage.setItem('quickapps_bookmarks_v1', JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    const droppedUrl = initialDroppedPayload?.text?.trim();
    if (droppedUrl && /^https?:\/\//i.test(droppedUrl)) {
      setQuery(droppedUrl);
    }
  }, [initialDroppedPayload?.timestamp]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((c) => (c === msg ? '' : c)), 2600);
  };

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (filter === 'unread' && (it.isRead || it.isArchived)) return false;
      if (filter === 'archived' && !it.isArchived) return false;
      if (filter === 'all' && it.isArchived) return false;
      if (q) {
        const hay = `${it.title} ${it.url} ${it.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filter, query]);

  const looksLikeUrl = useMemo(() => {
    const t = query.trim();
    return /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(t);
  }, [query]);

  const handleAddBookmark = async () => {
    let trimmed = query.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      trimmed = `https://${trimmed}`;
    }
    try {
      new URL(trimmed);
    } catch {
      flash('Enter a valid URL to save');
      return;
    }
    setIsAdding(true);
    playHapticSound('click');
    try {
      let hostTitle = trimmed;
      try {
        hostTitle = new URL(trimmed).hostname;
      } catch {
        // ignore
      }
      const snap = await bookmarkFetchSnapshot(trimmed);
      const newItem: BookmarkItem = {
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: trimmed,
        title: snap.title || hostTitle,
        description: snap.description,
        ogImage: snap.ogImage,
        snapshotText: snap.snapshotText,
        tags: [],
        isRead: false,
        isArchived: false,
        linkStatus: snap.ok ? 'alive' : undefined,
        addedAt: Date.now(),
      };
      setItems((prev) => [newItem, ...prev.filter((p) => p.url !== trimmed)]);
      setQuery('');
      flash(snap.snapshotText ? 'Saved with offline snapshot' : 'Saved bookmark');
    } finally {
      setIsAdding(false);
    }
  };

  const handleCheckDeadLinks = async () => {
    if (items.length === 0 || isCheckingLinks) return;
    setIsCheckingLinks(true);
    playHapticSound('click');
    try {
      const results = await bookmarkCheckLinks(items.map((i) => i.url));
      let deadCount = 0;
      setItems((prev) =>
        prev.map((it) => {
          const st = results[it.url];
          if (st === 'dead') deadCount++;
          return st ? { ...it, linkStatus: st } : it;
        })
      );
      flash(`Checked ${items.length} links (${deadCount} dead)`);
    } finally {
      setIsCheckingLinks(false);
    }
  };

  const handleImportBrowser = async () => {
    setIsImportingBrowser(true);
    playHapticSound('click');
    try {
      const imported = await bookmarkImportBrowser();
      if (!imported || imported.length === 0) {
        flash('No Chrome/Edge bookmarks found');
        return;
      }
      setItems((prev) => {
        const existing = new Set(prev.map((p) => p.url));
        const additions: BookmarkItem[] = [];
        for (const row of imported) {
          if (!row.url || existing.has(row.url)) continue;
          existing.add(row.url);
          additions.push({
            id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            url: row.url,
            title: row.title || row.url,
            tags: row.folder ? [row.folder.toLowerCase()] : ['imported'],
            isRead: false,
            isArchived: false,
            addedAt: Date.now(),
          });
        }
        flash(`Imported ${additions.length} browser bookmarks`);
        return [...additions, ...prev];
      });
    } finally {
      setIsImportingBrowser(false);
    }
  };

  const handleRefreshSnapshot = async (item: BookmarkItem) => {
    const snap = await bookmarkFetchSnapshot(item.url);
    setItems((prev) =>
      prev.map((p) =>
        p.id === item.id
          ? {
              ...p,
              title: snap.title || p.title,
              description: snap.description || p.description,
              ogImage: snap.ogImage || p.ogImage,
              snapshotText: snap.snapshotText || p.snapshotText,
              linkStatus: snap.ok ? 'alive' : 'dead',
            }
          : p
      )
    );
    flash(snap.snapshotText ? 'Offline snapshot updated' : 'Could not fetch snapshot');
  };

  const importJsonBookmarks = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result || '').trim();
      try {
        const data = JSON.parse(rawText);
        if (Array.isArray(data)) {
          const normalized: BookmarkItem[] = data
            .filter((it: any) => it && typeof it.url === 'string' && it.url.trim())
            .map((it: any, idx: number) => ({
              id: it.id || `bm-imp-${idx}-${Date.now()}`,
              url: String(it.url).trim(),
              title: String(it.title || it.url).trim(),
              description: it.description,
              ogImage: it.ogImage,
              snapshotText: it.snapshotText,
              tags: [],
              isRead: Boolean(it.isRead),
              isArchived: Boolean(it.isArchived),
              linkStatus: it.linkStatus,
              addedAt: Number(it.addedAt || Date.now()),
            }));
          setItems((prev) => {
            const existing = new Set(prev.map((p) => p.url));
            const additions = normalized.filter((n) => !existing.has(n.url));
            return [...additions, ...prev];
          });
          flash(`Imported ${normalized.length} bookmarks`);
          return;
        }
      } catch {
        // Fallback: parse Netscape HTML bookmarks (<A HREF="...">Title</A>)
        const matches = Array.from(rawText.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi));
        if (matches.length > 0) {
          const parsed: BookmarkItem[] = matches.map((m, idx) => ({
            id: `bm-html-${idx}-${Date.now()}`,
            url: m[1].trim(),
            title: m[2].replace(/<[^>]+>/g, '').trim() || m[1].trim(),
            tags: [],
            isRead: false,
            isArchived: false,
            addedAt: Date.now(),
          }));
          setItems((prev) => {
            const existing = new Set(prev.map((p) => p.url));
            const additions = parsed.filter((n) => !existing.has(n.url));
            return [...additions, ...prev];
          });
          flash(`Imported ${parsed.length} HTML bookmarks`);
          return;
        }
      }
      flash('Unsupported bookmark file format');
    };
    reader.readAsText(file);
  };

  const exportBookmarks = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const urlObj = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = urlObj;
    link.download = `quickapps-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(urlObj), 1000);
    flash(`Exported ${items.length} bookmarks`);
  };

  if (readerItem) {
    return (
      <div className="flex flex-col h-full overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => setReaderItem(null)}
            className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-semibold truncate max-w-[170px]">{readerItem.title}</span>
          </button>
          <button
            type="button"
            onClick={() => void openExternalLink(readerItem.url)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            title="Open original URL"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3 select-text">
          <h2 className="text-sm font-bold leading-snug">{readerItem.title}</h2>
          <div className="text-[10px] text-slate-400 break-all">{readerItem.url}</div>
          {readerItem.description && (
            <p className="text-[11px] text-slate-600 dark:text-zinc-300 italic border-l-2 border-slate-300 dark:border-zinc-700 pl-2.5">
              {readerItem.description}
            </p>
          )}
          <div className="text-[11px] leading-relaxed text-slate-700 dark:text-zinc-200 whitespace-pre-wrap">
            {readerItem.snapshotText || 'No offline snapshot saved yet. Click refresh on the card to capture readable text.'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none">
      {/* Header Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Bookmarks & Archive</span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isCheckingLinks}
            onClick={() => void handleCheckDeadLinks()}
            title="Check dead links"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
          >
            <Link2 className={`w-3.5 h-3.5 ${isCheckingLinks ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            disabled={isImportingBrowser}
            onClick={() => void handleImportBrowser()}
            title="Import Chrome / Edge Bookmarks"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={exportBookmarks}
            title="Export Bookmarks (.json)"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <label
            title="Import Bookmarks (.json or .html)"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <input
              type="file"
              accept=".json,.html,.htm,application/json,text/html"
              className="hidden"
              onChange={importJsonBookmarks}
            />
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Single Unified Search / Add Bar + Filter Tabs */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/70 dark:bg-zinc-900/70 border border-black/[0.05] dark:border-white/[0.08]">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 ml-1.5 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && looksLikeUrl) {
                void handleAddBookmark();
              }
            }}
            placeholder="Search bookmarks or paste URL to save..."
            className="min-w-0 flex-1 bg-transparent px-1 py-1 text-[11px] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none"
          />
          {looksLikeUrl && (
            <button
              type="button"
              disabled={isAdding}
              onClick={() => void handleAddBookmark()}
              title="Save URL & capture offline snapshot"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isAdding ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              <span>Save</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-zinc-900">
            {(['all', 'unread', 'archived'] as BookmarkFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold capitalize cursor-pointer ${
                  filter === f
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">
            {filteredItems.length} saved
          </span>
        </div>

        {statusMsg && (
          <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            {statusMsg}
          </div>
        )}

        {/* Bookmark Cards */}
        <div className="space-y-1.5">
          {filteredItems.length === 0 ? (
            <div className="text-center py-6 text-[10px] text-slate-400 dark:text-zinc-500">
              <Bookmark className="w-6 h-6 mx-auto mb-1 opacity-40" />
              No bookmarks in this view. Save a URL or click ✨ to import from Chrome/Edge.
            </div>
          ) : (
            filteredItems.map((b) => (
              <div
                key={b.id}
                className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playHapticSound('launch');
                        void openExternalLink(b.url);
                      }}
                      className="text-left w-full font-semibold text-[11px] text-slate-800 dark:text-zinc-100 hover:underline line-clamp-1 cursor-pointer"
                    >
                      {b.title}
                    </button>
                    <div className="text-[9px] text-slate-400 truncate">{b.url}</div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {b.linkStatus === 'alive' && (
                      <span title="Link alive">
                        <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      </span>
                    )}
                    {b.linkStatus === 'dead' && (
                      <span title="Dead link">
                        <AlertTriangle className="w-3 h-3 text-rose-500" />
                      </span>
                    )}
                  </div>
                </div>

                {b.description && (
                  <p className="text-[10px] text-slate-500 dark:text-zinc-400 line-clamp-2">
                    {b.description}
                  </p>
                )}

                <div className="flex items-center justify-end gap-1 pt-0.5">

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="Open Offline Reader Snapshot"
                      onClick={() => setReaderItem(b)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Refresh Preview & Snapshot"
                      onClick={() => void handleRefreshSnapshot(b)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title={b.isArchived ? 'Unarchive' : 'Archive'}
                      onClick={() =>
                        setItems((prev) =>
                          prev.map((p) =>
                            p.id === b.id ? { ...p, isArchived: !p.isArchived, isRead: true } : p
                          )
                        )
                      }
                      className={`p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer ${
                        b.isArchived ? 'text-amber-500' : 'text-slate-500'
                      }`}
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete bookmark"
                      onClick={() => setItems((prev) => prev.filter((p) => p.id !== b.id))}
                      className="p-1 rounded hover:bg-rose-500/10 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default BookmarksExtension;
