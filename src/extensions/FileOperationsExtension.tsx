import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  Files,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderSync,
  RefreshCw,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  UtilityFileOperation,
  UtilityFileOperationProgress,
  UtilityRenameMode,
} from '../types';
import { ExtensionComponentProps } from './types';
import {
  getFilePathFromDrop,
  playHapticSound,
  revealInExplorer,
} from '../services/electronService';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function previewName(
  source: string,
  index: number,
  mode: UtilityRenameMode,
  find: string,
  replace: string,
  startNumber: number,
  pattern: string
): string {
  const slash = Math.max(source.lastIndexOf('/'), source.lastIndexOf('\\'));
  const dir = source.slice(0, slash + 1);
  const base = source.slice(slash + 1);
  if (mode === 'replace') {
    return dir + (find ? base.replaceAll(find, replace) : `${replace || 'renamed'}_${base}`);
  }
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot) : '';
  const name = ext ? base.slice(0, -ext.length) : base;
  const hasExt = /\{ext\}/i.test(pattern);
  const formatted = pattern
    .replace(/\{(?:n|number|index)\}/gi, String(startNumber + index))
    .replace(/\{name\}/gi, name)
    .replace(/\{ext\}/gi, ext.replace(/^\./, ''));
  return dir + (hasExt ? formatted : `${formatted}${ext}`);
}

export const FileOperationsExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [sources, setSources] = useState<string[]>([]);
  const [destination, setDestination] = useState('');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [renameMode, setRenameMode] = useState<UtilityRenameMode>('replace');
  const [startNumber, setStartNumber] = useState(1);
  const [numberPattern, setNumberPattern] = useState('File_{n}');
  const [status, setStatus] = useState('');
  const [lastTargetPath, setLastTargetPath] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<UtilityFileOperationProgress | null>(null);
  const [runningOperation, setRunningOperation] = useState<UtilityFileOperation | null>(null);

  useEffect(
    () =>
      window.electronAPI?.onUtilityFileProgress((update) => {
        setProgress(update);
      }),
    []
  );

  const renamePreview = useMemo(
    () =>
      sources.map((source, index) =>
        previewName(source, index, renameMode, find, replace, startNumber, numberPattern)
      ),
    [sources, renameMode, find, replace, startNumber, numberPattern]
  );

  const chooseFiles = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFile({ multiple: true });
      if (!result || result.canceled) return;
      const incoming = result.filePaths || [];
      setSources((prev) => Array.from(new Set([...prev, ...incoming])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not choose files.');
    }
  };

  const addSourceFolder = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({
        title: 'Choose source folder',
      });
      if (!result || result.canceled) return;
      const incoming = result.filePaths || [];
      setSources((prev) => Array.from(new Set([...prev, ...incoming])));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not choose folder.');
    }
  };

  const chooseDestination = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({ title: 'Choose destination' });
      if (!result || result.canceled) return;
      setDestination(result.filePaths?.[0] || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not choose destination.');
    }
  };

  const removeSourceItem = (target: string) => {
    setSources((prev) => prev.filter((item) => item !== target));
  };

  const run = async (operation: UtilityFileOperation) => {
    if (runningOperation) return;
    setError('');
    setStatus('');
    setLastTargetPath('');
    setProgress(null);

    let activeSources = sources;
    if (!activeSources.length) {
      if (operation === 'organize') {
        const picked = await window.electronAPI?.selectFolder({
          title: 'Choose folder to organize by category',
        });
        if (!picked || picked.canceled || !picked.filePaths?.length) return;
        activeSources = picked.filePaths;
        setSources(activeSources);
      } else {
        setError('Add files or a folder first.');
        return;
      }
    }

    let activeDestination = destination.trim();
    if ((operation === 'copy' || operation === 'move') && !activeDestination) {
      const pickedDest = await window.electronAPI?.selectFolder({
        title:
          operation === 'move'
            ? 'Choose target folder to move items into'
            : 'Choose target folder to copy items into',
      });
      if (!pickedDest || pickedDest.canceled || !pickedDest.filePaths?.[0]) {
        return;
      }
      activeDestination = pickedDest.filePaths[0];
      setDestination(activeDestination);
    }

    playHapticSound('launch');
    setRunningOperation(operation);
    try {
      const result = await window.electronAPI?.utilityFileOperation({
        operation,
        sources: activeSources,
        destination: activeDestination,
        find,
        replace,
        renameMode,
        startNumber,
        numberPattern,
      });
      if (!result?.success) throw new Error(result?.error || 'File operation failed.');
      const updated = Array.isArray(result.updatedSources) ? result.updatedSources : [];
      if (updated.length > 0) {
        setSources(updated);
        setLastTargetPath(activeDestination || updated[0]);
      } else if (activeDestination) {
        setLastTargetPath(activeDestination);
      }
      setStatus(
        operation === 'rename'
          ? `Renamed ${activeSources.length} item(s).`
          : operation === 'organize'
            ? `Organized ${updated.length || activeSources.length} file(s) into category folders.`
            : operation === 'move'
              ? `Moved ${activeSources.length} item(s) to target folder.`
              : `Copied ${activeSources.length} item(s) to target folder.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File operation failed.');
    } finally {
      setRunningOperation(null);
    }
  };

  const percent = progress?.percent ?? 0;
  const isTransfer =
    runningOperation === 'copy' ||
    runningOperation === 'move' ||
    runningOperation === 'organize';

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          const incoming: string[] = [];
          for (let i = 0; i < e.dataTransfer.files.length; i++) {
            const p = getFilePathFromDrop(e.dataTransfer.files[i]);
            if (p) incoming.push(p);
          }
          if (incoming.length > 0) {
            setSources((prev) => Array.from(new Set([...prev, ...incoming])));
            playHapticSound('drop');
          }
        }
      }}
      className="flex h-full flex-col overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none"
    >
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] px-3.5 py-2.5 shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 -ml-1 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="font-semibold text-xs truncate">File Studio</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {sources.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-sky-500/15 text-sky-600 dark:text-sky-400 tabular-nums">
              {sources.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => void chooseFiles()}
            disabled={!!runningOperation}
            title="Add files"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <Files className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void addSourceFolder()}
            disabled={!!runningOperation}
            title="Add source folder"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void chooseDestination()}
            disabled={!!runningOperation}
            title="Choose target destination folder"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          {sources.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSources([]);
                setStatus('');
                setError('');
                playHapticSound('click');
              }}
              title="Clear selected items"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {/* Source & Destination Controls */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => void chooseFiles()}
            disabled={!!runningOperation}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2 py-2 text-[11px] font-medium whitespace-nowrap text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <Files className="h-3.5 w-3.5 text-sky-500 shrink-0" />
            <span className="truncate">Files ({sources.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void addSourceFolder()}
            disabled={!!runningOperation}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2 py-2 text-[11px] font-medium whitespace-nowrap text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span className="truncate">Folder</span>
          </button>
          <button
            type="button"
            onClick={() => void chooseDestination()}
            disabled={!!runningOperation}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2 py-2 text-[11px] font-medium whitespace-nowrap text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Target Dir</span>
          </button>
        </div>

        {/* Selected Sources List */}
        {sources.length > 0 && (
          <div className="max-h-24 space-y-1 overflow-y-auto rounded-xl bg-white/70 dark:bg-zinc-900/60 border border-black/[0.05] dark:border-white/[0.06] p-2">
            {sources.map((source) => (
              <div
                key={source}
                className="flex items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-zinc-300"
              >
                <span className="truncate" title={source}>
                  {source.split(/[\\/]/).pop() || source}
                </span>
                <button
                  type="button"
                  onClick={() => removeSourceItem(source)}
                  className="text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {destination && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 text-[10px] text-emerald-700 dark:text-emerald-300">
            <span className="truncate" title={destination}>
              Target: {destination}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void revealInExplorer(destination)}
                title="Open destination in Explorer"
                className="p-0.5 hover:opacity-80 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setDestination('')}
                title="Clear target directory"
                className="p-0.5 hover:opacity-80 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Transfer & Organize Actions */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => void run('organize')}
            disabled={!!runningOperation}
            title="Auto-organize files into Images, Docs, Videos, Audio, Archives, Code folders"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 px-2 py-2 text-[11px] font-semibold whitespace-nowrap text-sky-700 hover:bg-sky-500/25 disabled:opacity-40 dark:text-sky-300 cursor-pointer"
          >
            <FolderSync className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Organize</span>
          </button>
          <button
            type="button"
            onClick={() => void run('copy')}
            disabled={!!runningOperation || sources.length === 0}
            title="Copy selected items to target directory"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-2 py-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Copy to Dir</span>
          </button>
          <button
            type="button"
            onClick={() => void run('move')}
            disabled={!!runningOperation || sources.length === 0}
            title="Move selected items to target directory"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-2 py-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-200 disabled:opacity-40 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="truncate">Move to Dir</span>
          </button>
        </div>

        {/* Batch Rename Card */}
        <section className="space-y-2 rounded-2xl border border-black/[0.06] bg-white/80 p-3 dark:border-white/[0.08] dark:bg-zinc-900/70">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold">Batch Rename</span>
            <span className="text-[9px] text-slate-400 truncate">
              Tokens: {'{name}'}, {'{n}'}, {'{ext}'}
            </span>
          </div>
          <select
            value={renameMode}
            onChange={(event) => setRenameMode(event.target.value as UtilityRenameMode)}
            disabled={!!runningOperation}
            className="w-full rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-800 dark:bg-zinc-800 dark:text-zinc-100 outline-none"
          >
            <option value="replace">Find & Replace text</option>
            <option value="numbered">Numbered sequence (Pattern)</option>
            <option value="pattern">Custom pattern ({'{name}_{n}'})</option>
          </select>

          {renameMode === 'replace' ? (
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={find}
                onChange={(event) => setFind(event.target.value)}
                placeholder="Find text (optional)"
                className="min-w-0 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] dark:bg-zinc-800 outline-none"
              />
              <input
                value={replace}
                onChange={(event) => setReplace(event.target.value)}
                placeholder="Replace / prefix"
                className="min-w-0 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] dark:bg-zinc-800 outline-none"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                min={0}
                value={startNumber}
                onChange={(event) => setStartNumber(Number(event.target.value))}
                aria-label="Starting number"
                className="min-w-0 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] dark:bg-zinc-800 outline-none"
              />
              <input
                value={numberPattern}
                onChange={(event) => setNumberPattern(event.target.value)}
                placeholder="File_{n}"
                aria-label="Name pattern"
                className="min-w-0 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] dark:bg-zinc-800 outline-none"
              />
            </div>
          )}

          {sources.length > 0 && (
            <div className="max-h-24 space-y-0.5 overflow-y-auto rounded-lg bg-slate-100/70 dark:bg-zinc-800/60 p-2 text-[9px] font-mono text-slate-500 dark:text-zinc-400">
              {renamePreview.map((name, index) => (
                <div key={`${sources[index]}-preview`} className="truncate">
                  {sources[index].split(/[\\/]/).pop()} →{' '}
                  <span className="text-sky-600 dark:text-sky-400 font-semibold">
                    {name.split(/[\\/]/).pop()}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void run('rename')}
            disabled={!!runningOperation || sources.length === 0}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 font-semibold text-white whitespace-nowrap hover:bg-sky-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span>Run Batch Rename</span>
          </button>
        </section>

        {isTransfer && progress && (
          <div className="space-y-1.5 rounded-xl bg-slate-100 p-2.5 dark:bg-zinc-900" role="status">
            <div className="flex justify-between gap-2 text-[10px]">
              <span>
                {runningOperation === 'copy'
                  ? 'Copying'
                  : runningOperation === 'move'
                    ? 'Moving'
                    : 'Organizing'}{' '}
                · {Math.round(percent)}%
              </span>
              <span className="shrink-0 text-slate-500 dark:text-zinc-400">
                {progress.completedFiles}/{progress.totalFiles} files
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-slate-300 dark:bg-zinc-700"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label="File operation progress"
            >
              <div
                className="h-full bg-sky-500 transition-[width]"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="flex justify-between text-[9px] text-slate-500 dark:text-zinc-400">
              <span>
                {formatBytes(progress.completedBytes)} / {formatBytes(progress.totalBytes)}
              </span>
              {progress.currentPath && (
                <span className="max-w-[55%] truncate" title={progress.currentPath}>
                  {progress.currentPath.split(/[\\/]/).pop()}
                </span>
              )}
            </div>
          </div>
        )}

        {runningOperation && !isTransfer && (
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            <span>Renaming files...</span>
          </div>
        )}

        {status && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-[10px] text-emerald-700 dark:text-emerald-400"
          >
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{status}</span>
            </div>
            {lastTargetPath && (
              <button
                type="button"
                onClick={() => void revealInExplorer(lastTargetPath)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 font-semibold shrink-0 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span>Reveal</span>
              </button>
            )}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-2.5 text-[10px] text-rose-600 dark:text-rose-400"
          >
            {error}
          </div>
        )}
      </div>
    </div>
  );
};

export default FileOperationsExtension;
