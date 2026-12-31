import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  AppWindow,
  FileText,
  Bookmark,
  Calculator,
  Zap,
  Globe,
  Check,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ExtensionId, EverythingSearchEntry, InstalledDesktopApp } from '../types';
import { EXTENSIONS_CATALOG, ExtensionIcon } from './registry';
import {
  centerResize,
  convertImagesBatch,
  downloadsOrganize,
  getExplorerSelection,
  getInstalledDesktopApps,
  launchShortcut,
  openExtensionInEdge,
  openExternalLink,
  pdfConvertOffice,
  playHapticSound,
  quickControlsAction,
  revealInExplorer,
  searchEverything,
} from '../services/electronService';

interface LauncherResult {
  id: string;
  kind: 'action' | 'calc' | 'extension' | 'app' | 'file' | 'bookmark' | 'web';
  extId?: ExtensionId;
  title: string;
  run: () => Promise<void> | void;
}

const EXTENSION_KEYWORDS: Partial<Record<ExtensionId, string>> = {
  imageconverter: 'compress convert resize png jpg webp image photo img2pdf',
  pdfconverter: 'pdf merge split rotate compress docx word',
  folderview: 'folder share qr preview browse',
  spacehog: 'disk space wiztree treemap duplicate cleanup',
  quickdownloads: 'downloads organize sort clean',
  quickwhiteboard: 'draw sketch excalidraw whiteboard diagram',
  screenrecorder: 'record video screen capture',
  tilingmanager: 'window snap tile left right layout',
  bookmarks: 'links read later archive snapshot',
  mooddrop: 'moodboard palette color',
  zipper: 'zip extract archive compress',
};

function tryEvalMath(expr: string): string | null {
  const cleaned = expr.replace(/^=/, '').trim();
  if (!cleaned || !/^[0-9+\-*/().%\s^]+$/.test(cleaned)) return null;
  if (!/[+\-*/%^]/.test(cleaned)) return null;
  try {
    const jsExpr = cleaned.replace(/\^/g, '**');
    const val = Function(`"use strict"; return (${jsExpr})`)();
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
    }
  } catch {
    // ignore
  }
  return null;
}

export const WoxLauncherExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  const [query, setQuery] = useState('');
  const [apps, setApps] = useState<InstalledDesktopApp[]>([]);
  const [files, setFiles] = useState<EverythingSearchEntry[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [toast, setToast] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    void getInstalledDesktopApps().then((list) => setApps(list || []));
    void getExplorerSelection(false).then((sel) => {
      if (sel && sel.length > 0) setSelectedPaths(sel);
    });
    const unsub = (window.electronAPI as any)?.onExplorerSelection?.((sel: string[]) => {
      if (Array.isArray(sel) && sel.length > 0) setSelectedPaths(sel);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || q.startsWith('=') || q.startsWith('>')) {
      setFiles([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchEverything(q, { limit: 8 }).then((res) => {
        setFiles(res?.entries || []);
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [query]);

  const bookmarks = useMemo(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('quickapps_bookmarks_v1') || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? '' : c)), 2000);
  };

  const openExtWithPayload = (id: ExtensionId, payloadFiles?: string[]) => {
    if (isCentered) {
      void openExtensionInEdge(id, payloadFiles);
      return;
    }
    window.dispatchEvent(
      new CustomEvent('quickapps:open-extension', {
        detail: payloadFiles?.length
          ? { id, payload: { files: payloadFiles, timestamp: Date.now() } }
          : id,
      })
    );
  };

  const primarySelection = selectedPaths[0] || '';
  const primaryName = primarySelection ? primarySelection.split(/[/\\]/).pop() || primarySelection : '';
  const isSelectedImage = /\.(png|jpg|jpeg|webp|avif|tiff|bmp|gif)$/i.test(primaryName);
  const isSelectedPdf = /\.pdf$/i.test(primaryName);
  const isSelectedFolder = Boolean(primarySelection && !/\.[a-z0-9]{1,6}$/i.test(primaryName));

  const results = useMemo<LauncherResult[]>(() => {
    const raw = query.trim();
    const q = raw.toLowerCase();
    const out: LauncherResult[] = [];
    if (!q) return out;

    const calcVal = tryEvalMath(raw);
    if (calcVal !== null) {
      out.push({
        id: 'calc-result',
        kind: 'calc',
        title: `= ${calcVal}`,
        run: async () => {
          await navigator.clipboard.writeText(calcVal);
          showToast(`Copied ${calcVal}`);
        },
      });
    }

    if (primarySelection) {
      if (isSelectedImage && ('compress webp png jpg quickimage'.includes(q) || q.includes('compress') || q.includes('webp') || q.includes('png') || q.includes('jpg'))) {
        out.push({
          id: 'ctx-compress-webp',
          kind: 'action',
          title: `Compress ${primaryName} → WebP`,
          run: async () => {
            await convertImagesBatch({ paths: selectedPaths, format: 'webp', quality: 72 });
            showToast('Compressed to WebP');
          },
        });
        out.push({
          id: 'ctx-convert-png',
          kind: 'action',
          title: `Convert ${primaryName} → PNG`,
          run: async () => {
            await convertImagesBatch({ paths: selectedPaths, format: 'png', quality: 90 });
            showToast('Converted to PNG');
          },
        });
      }
      if (isSelectedFolder && ('folderview share qr'.includes(q) || q.includes('folder'))) {
        out.push({
          id: 'ctx-folderview',
          kind: 'extension',
          extId: 'folderview',
          title: `FolderView — ${primaryName}`,
          run: () => openExtWithPayload('folderview', [primarySelection]),
        });
      }
      if (isSelectedFolder && ('spacehog disk wiztree'.includes(q) || q.includes('space'))) {
        out.push({
          id: 'ctx-spacehog',
          kind: 'extension',
          extId: 'spacehog',
          title: `SpaceHog — ${primaryName}`,
          run: () => openExtWithPayload('spacehog', [primarySelection]),
        });
      }
      if (isSelectedPdf && ('docx word pdf'.includes(q) || q.includes('docx'))) {
        out.push({
          id: 'ctx-pdf2docx',
          kind: 'action',
          title: `Convert ${primaryName} → DOCX`,
          run: async () => {
            const res = await pdfConvertOffice(primarySelection, 'pdf2docx');
            showToast(res.success ? 'Converted to DOCX' : 'Failed');
          },
        });
      }
    }

    const sysCmds: { keys: string; title: string; run: () => Promise<void> | void }[] = [
      { keys: 'lock', title: 'Lock PC', run: () => void quickControlsAction('lock') },
      { keys: 'sleep', title: 'Sleep PC', run: () => void quickControlsAction('sleep') },
      {
        keys: 'caffeine awake',
        title: 'Toggle Caffeine',
        run: async () => {
          const res = await quickControlsAction('caffeine');
          showToast(res?.caffeine ? 'Caffeine ON' : 'Caffeine OFF');
        },
      },
      {
        keys: 'organize downloads sort',
        title: 'Organise Downloads',
        run: async () => {
          const res = await downloadsOrganize(false);
          showToast(`Organized ${res.moves?.length || 0}`);
        },
      },
    ];
    for (const cmd of sysCmds) {
      if (cmd.keys.includes(q.replace(/^>/, ''))) {
        out.push({ id: `sys-${cmd.title}`, kind: 'action', title: cmd.title, run: cmd.run });
      }
    }

    for (const ext of EXTENSIONS_CATALOG) {
      if (ext.id === 'woxlauncher') continue;
      const kw = EXTENSION_KEYWORDS[ext.id] || '';
      if (ext.title.toLowerCase().includes(q) || ext.id.toLowerCase().includes(q) || kw.includes(q)) {
        out.push({
          id: `ext-${ext.id}`,
          kind: 'extension',
          extId: ext.id,
          title: ext.title,
          run: () => openExtWithPayload(ext.id, primarySelection ? selectedPaths : undefined),
        });
      }
    }

    for (const app of apps) {
      if (app.name.toLowerCase().includes(q)) {
        out.push({
          id: `app-${app.id}`,
          kind: 'app',
          title: app.name,
          run: async () => {
            await launchShortcut({
              id: app.id,
              title: app.name,
              target: app.launchTarget,
              type: 'app',
              icon: '',
            });
          },
        });
      }
      if (out.length > 16) break;
    }

    for (const b of bookmarks) {
      if (String(b.title || '').toLowerCase().includes(q) || String(b.url || '').toLowerCase().includes(q)) {
        out.push({
          id: `bm-${b.url}`,
          kind: 'bookmark',
          title: b.title || b.url,
          run: () => void openExternalLink(b.url),
        });
      }
    }

    for (const f of files) {
      out.push({
        id: `file-${f.path}`,
        kind: 'file',
        title: f.name,
        run: () => void revealInExplorer(f.path),
      });
    }

    if (raw.length >= 2) {
      const term = raw.replace(/^g\s+/i, '');
      out.push({
        id: 'web-google',
        kind: 'web',
        title: `Search "${term}"`,
        run: () => void openExternalLink(`https://www.google.com/search?q=${encodeURIComponent(term)}`),
      });
    }

    return out.slice(0, 7);
  }, [query, apps, bookmarks, files, primarySelection, primaryName, selectedPaths, isSelectedImage, isSelectedFolder, isSelectedPdf]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [results.length]);

  useEffect(() => {
    if (!isCentered) return;
    const targetH = results.length > 0 ? Math.min(368, 72 + results.length * 42) : 68;
    void centerResize(620, targetH);
  }, [isCentered, results.length]);

  // Auto-close after 6 seconds of inactivity if user hasn't typed or interacted
  useEffect(() => {
    if (!isCentered) return;
    const timer = setTimeout(() => {
      onBack();
    }, 6000);
    return () => clearTimeout(timer);
  }, [isCentered, query, selectedIndex, onBack]);

  const ghostSuffix = useMemo(() => {
    if (!query || results.length === 0) return '';
    const firstTitle = results[selectedIndex]?.title || results[0]?.title || '';
    if (firstTitle.toLowerCase().startsWith(query.toLowerCase())) {
      return firstTitle.slice(query.length);
    }
    return '';
  }, [query, results, selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Tab' && ghostSuffix) {
      e.preventDefault();
      setQuery(query + ghostSuffix);
    } else if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      playHapticSound('launch');
      void results[selectedIndex].run();
    } else if (e.key === 'Escape') {
      if (query) setQuery('');
      else onBack();
    }
  };

  return (
    <div
      className="flex flex-col w-full h-full overflow-hidden bg-white/95 dark:bg-zinc-950/95 text-slate-900 dark:text-zinc-100 select-none"
      onKeyDown={handleKeyDown}
    >
      {/* Minimal Wox Search Bar with Inline Ghost Autocomplete */}
      <div className="relative flex items-center gap-3 px-4 h-[66px] shrink-0">
        <div className="relative flex-1 flex items-center min-w-0">
          {ghostSuffix && (
            <div className="pointer-events-none absolute inset-0 flex items-center text-[17px] font-normal whitespace-pre overflow-hidden">
              <span className="text-transparent">{query}</span>
              <span className="text-slate-400/70 dark:text-zinc-500/70">{ghostSuffix}</span>
            </div>
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={primaryName ? `Search action for ${primaryName}...` : 'Search...'}
            className="relative z-10 w-full bg-transparent text-[17px] font-normal text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 outline-none"
          />
        </div>

        {toast ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
            <Check className="w-3 h-3" />
            {toast}
          </span>
        ) : (
          <Search className="w-5 h-5 text-slate-400 dark:text-zinc-500 shrink-0" />
        )}
      </div>

      {/* Clean Single-Line Results */}
      {results.length > 0 && (
        <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
          {results.map((item, idx) => {
            const active = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  playHapticSound('launch');
                  void item.run();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full flex items-center gap-3 px-3 h-10 rounded-lg text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#ff007f] text-white'
                    : 'text-slate-800 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900'
                }`}
              >
                <span className="w-5 h-5 flex items-center justify-center shrink-0">
                  {item.kind === 'extension' && item.extId ? (
                    <ExtensionIcon
                      id={item.extId}
                      className={`w-4 h-4 ${active ? 'text-white' : ''}`}
                    />
                  ) : item.kind === 'calc' ? (
                    <Calculator className="w-4 h-4" />
                  ) : item.kind === 'action' ? (
                    <Zap className="w-4 h-4" />
                  ) : item.kind === 'app' ? (
                    <AppWindow className="w-4 h-4" />
                  ) : item.kind === 'bookmark' ? (
                    <Bookmark className="w-4 h-4" />
                  ) : item.kind === 'file' ? (
                    <FileText className="w-4 h-4" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                </span>
                <span className="text-[13px] font-medium truncate flex-1">{item.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default WoxLauncherExtension;
