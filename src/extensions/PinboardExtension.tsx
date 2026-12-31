import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  FilePlus,
  FolderPlus,
  FolderOpen,
  ArrowRight,
  Check,
  Trash2,
  Folder,
  FileText,
  X,
  Eye,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { PinboardItemMeta } from '../types';
import {
  getFilePathFromDrop,
  inspectPinboardPaths,
  movePinboardItems,
  pickSystemFile,
  pickSystemFolder,
  playHapticSound,
  revealInExplorer,
} from '../services/electronService';

const STORAGE_KEY = 'quickapps_ext_pinboard_v1';
const SHELF_CHANNEL = 'quickapps_pinboard_shelf_v1';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const PinboardExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  const [items, setItems] = useState<PinboardItemMeta[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [destinationDir, setDestinationDir] = useState<string>('');
  const [showMovePreview, setShowMovePreview] = useState<boolean>(false);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
    try {
      const ch = new BroadcastChannel(SHELF_CHANNEL);
      ch.postMessage({ type: 'SYNC', items });
      ch.close();
    } catch {
      // ignore
    }
  }, [items]);

  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(SHELF_CHANNEL);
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

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2200);
  };

  const addPathsToShelf = async (rawPaths: string[]) => {
    const uniqueNew = rawPaths.filter(
      (p) => p && !items.some((existing) => existing.path.toLowerCase() === p.toLowerCase())
    );
    if (uniqueNew.length === 0) return;

    const inspected = await inspectPinboardPaths(uniqueNew);
    setItems((prev) => [...inspected, ...prev]);
    setSelectedPaths((prev) => [
      ...prev,
      ...inspected.map((i) => i.path).filter((p) => !prev.includes(p)),
    ]);
    playHapticSound('drop');
  };

  const handlePickFiles = async () => {
    const res = await pickSystemFile();
    if (!res.canceled && res.filePaths.length > 0) {
      await addPathsToShelf(res.filePaths);
    }
  };

  const handlePickFolder = async () => {
    const res = await pickSystemFolder();
    if (!res.canceled && res.filePaths.length > 0) {
      await addPathsToShelf(res.filePaths);
    }
  };

  const handlePickDestination = async () => {
    const res = await pickSystemFolder();
    if (!res.canceled && res.filePaths.length > 0) {
      setDestinationDir(res.filePaths[0]);
      setShowMovePreview(true);
      playHapticSound('click');
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const droppedPaths: string[] = [];
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const f = e.dataTransfer.files[i];
        const p = getFilePathFromDrop(f) || f.name;
        if (p) droppedPaths.push(p);
      }
    } else {
      const text = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list');
      if (text) droppedPaths.push(text.trim());
    }

    if (droppedPaths.length > 0) {
      await addPathsToShelf(droppedPaths);
    }
  };

  const toggleSelect = (p: string) => {
    setSelectedPaths((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
    playHapticSound('click');
  };

  const toggleSelectAll = () => {
    if (selectedPaths.length === items.length) {
      setSelectedPaths([]);
    } else {
      setSelectedPaths(items.map((i) => i.path));
    }
    playHapticSound('click');
  };

  const removeItem = (p: string) => {
    setItems((prev) => prev.filter((i) => i.path !== p));
    setSelectedPaths((prev) => prev.filter((item) => item !== p));
    playHapticSound('click');
  };

  const clearShelf = () => {
    setItems([]);
    setSelectedPaths([]);
    setShowMovePreview(false);
    playHapticSound('click');
  };

  const selectedItems = useMemo(
    () => items.filter((i) => selectedPaths.includes(i.path)),
    [items, selectedPaths]
  );

  const executeBatchMove = async () => {
    if (!destinationDir || selectedItems.length === 0) return;
    setIsMoving(true);
    try {
      const res = await movePinboardItems(
        selectedItems.map((i) => i.path),
        destinationDir
      );
      const movedMap = new Map<string, string>();
      let okCount = 0;
      for (const r of res.results) {
        if (r.success) {
          okCount += 1;
          movedMap.set(r.source, r.destination);
        }
      }

      setItems((prev) =>
        prev.map((item) => {
          const newPath = movedMap.get(item.path);
          if (!newPath) return item;
          return {
            ...item,
            path: newPath,
            parentDir: destinationDir,
          };
        })
      );
      setSelectedPaths((prev) => prev.map((p) => movedMap.get(p) || p));
      setShowMovePreview(false);
      playHapticSound('launch');
      flashStatus(`Moved ${okCount}/${selectedItems.length}`);
    } finally {
      setIsMoving(false);
    }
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
          <span className="font-semibold text-xs truncate">Pinboard</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Add files to shelf"
            onClick={handlePickFiles}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Add folder to shelf"
            onClick={handlePickFolder}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          {items.length > 0 && (
            <button
              type="button"
              title="Clear shelf"
              onClick={clearShelf}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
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
        {/* Dropzone */}
        <div
          onClick={handlePickFiles}
          title="Drop files or folders here"
          className={`p-2.5 rounded-2xl border-2 border-dashed text-center transition-all cursor-pointer ${
            isDragOver
              ? 'border-indigo-500 bg-indigo-500/10'
              : 'border-black/10 dark:border-white/15 bg-white/60 dark:bg-zinc-900/60 hover:bg-white/90 dark:hover:bg-zinc-900'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
            Drop files or folders to stage
          </div>
        </div>

        {statusMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Batch Selection & Staging Controls */}
        {items.length > 0 && (
          <div className="flex items-center justify-between px-0.5">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {selectedPaths.length === items.length ? 'Deselect all' : `Select all (${items.length})`}
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={selectedItems.length === 0}
                title="Pick destination folder & preview move"
                onClick={handlePickDestination}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                <span>Stage Move ({selectedItems.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Staging Move Preview Panel */}
        {showMovePreview && destinationDir && selectedItems.length > 0 && (
          <div className="p-2.5 rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/15 border border-indigo-500/25 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                Move Preview ({selectedItems.length})
              </span>
              <button
                type="button"
                title="Close preview"
                onClick={() => setShowMovePreview(false)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
              {selectedItems.map((item) => {
                const sep = destinationDir.includes('/') ? '/' : '\\';
                const targetPreview = `${destinationDir.replace(/[/\\]$/, '')}${sep}${item.name}`;
                return (
                  <div
                    key={`preview-${item.path}`}
                    className="p-1.5 rounded-lg bg-white/80 dark:bg-zinc-900/80 text-[10px] font-mono space-y-0.5"
                  >
                    <div className="text-slate-400 dark:text-zinc-500 truncate" title={item.path}>
                      {item.parentDir}
                    </div>
                    <div
                      className="flex items-center gap-1 text-slate-900 dark:text-zinc-100 font-semibold truncate"
                      title={targetPreview}
                    >
                      <ArrowRight className="w-3 h-3 text-indigo-500 shrink-0" />
                      <span className="truncate">{targetPreview}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={handlePickDestination}
                className="flex-1 py-1.5 px-2 rounded-xl text-[10px] font-semibold bg-white/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Change Folder
              </button>
              <button
                type="button"
                disabled={isMoving}
                onClick={() => void executeBatchMove()}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-[10px] font-semibold bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>{isMoving ? 'Moving...' : 'Confirm Move'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Shelf Items List */}
        <div className={isCentered ? 'grid grid-cols-3 gap-3' : 'space-y-1.5'}>
          {items.map((item) => {
            const isSelected = selectedPaths.includes(item.path);
            return (
              <div
                key={item.path}
                onClick={() => toggleSelect(item.path)}
                className={`group flex items-center justify-between gap-2 p-2 rounded-xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white/90 dark:bg-zinc-900/90 border-black/15 dark:border-white/20 shadow-xs'
                    : 'bg-white/50 dark:bg-zinc-900/40 border-black/[0.04] dark:border-white/[0.05] opacity-75'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelect(item.path)}
                    className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-zinc-100 shrink-0 cursor-pointer"
                  />
                  {item.isDirectory ? (
                    <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-800 dark:text-zinc-100 truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 truncate">
                      {item.parentDir}
                      {item.size > 0 ? ` · ${formatBytes(item.size)}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Open location"
                    onClick={(e) => {
                      e.stopPropagation();
                      void revealInExplorer(item.path);
                      playHapticSound('launch');
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Remove from shelf"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeItem(item.path);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PinboardExtension;
