import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Files,
  FolderOpen,
  FolderPlus,
  PackageOpen,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  getFilePathFromDrop,
  playHapticSound,
  revealInExplorer,
} from '../services/electronService';

type ZipOperation = 'zip' | 'unzip';

export const ZipperExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  initialDroppedPayload,
}) => {
  const [mode, setMode] = useState<ZipOperation>('zip');
  const [sources, setSources] = useState<string[]>([]);
  const [archive, setArchive] = useState('');
  const [destination, setDestination] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [savedTarget, setSavedTarget] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const incoming = initialDroppedPayload?.files;
    if (!incoming || incoming.length === 0) return;
    const first = incoming[0];
    const isArchive = /\.(zip|7z|tar|gz|tgz|rar)$/i.test(first);
    if (isArchive && incoming.length === 1) {
      setMode('unzip');
      setArchive(first);
      setDestination(first.replace(/\.[^.]+$/, ''));
      setStatus(`Ready to extract ${first.split(/[/\\]/).pop()}`);
      setError('');
    } else {
      setMode('zip');
      setSources(incoming);
      const slash = Math.max(first.lastIndexOf('/'), first.lastIndexOf('\\'));
      const dir = slash >= 0 ? first.slice(0, slash + 1) : '';
      const base = slash >= 0 ? first.slice(slash + 1) : first;
      const stem = base.replace(/\.[^.]+$/, '') || 'archive';
      setArchive(`${dir}${stem}.zip`);
      setStatus(`Ready to compress ${incoming.length} item${incoming.length === 1 ? '' : 's'}`);
      setError('');
    }
  }, [initialDroppedPayload?.timestamp]);

  const autoSuggestZipPath = (paths: string[]) => {
    if (!paths.length) return;
    const first = paths[0];
    const slash = Math.max(first.lastIndexOf('/'), first.lastIndexOf('\\'));
    const dir = slash >= 0 ? first.slice(0, slash + 1) : '';
    const base = slash >= 0 ? first.slice(slash + 1) : first;
    const stem = base.replace(/\.[^.]+$/, '') || 'archive';
    setArchive((curr) => curr.trim() || `${dir}${stem}.zip`);
  };

  const chooseSourceFiles = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFile({ multiple: true });
      if (!result || result.canceled) return;
      const incoming = result.filePaths ?? [];
      const next = Array.from(new Set([...sources, ...incoming]));
      setSources(next);
      autoSuggestZipPath(next);
      setStatus('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select files.');
    }
  };

  const chooseSourceFolder = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({
        title: 'Choose folder to compress',
      });
      if (!result || result.canceled) return;
      const incoming = result.filePaths ?? [];
      const next = Array.from(new Set([...sources, ...incoming]));
      setSources(next);
      autoSuggestZipPath(next);
      setStatus('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select folder.');
    }
  };

  const chooseOutputZipFolder = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({
        title: 'Choose folder to save ZIP archive',
      });
      if (!result || result.canceled) return;
      const dir = result.filePaths?.[0];
      if (dir) {
        const currentFileName =
          archive.split(/[\\/]/).pop()?.replace(/\.zip$/i, '') || 'archive';
        const sep = dir.includes('/') ? '/' : '\\';
        setArchive(`${dir.replace(/[\\/]$/, '')}${sep}${currentFileName}.zip`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select folder.');
    }
  };

  const chooseExistingArchive = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFile({
        multiple: false,
        filters: [{ name: 'Archives', extensions: ['zip', 'tar', 'gz', 'tgz', '7z'] }],
      });
      if (!result || result.canceled) return;
      const selected = result.filePaths?.[0];
      if (selected) {
        setArchive(selected);
        const defaultExtractDir = selected.replace(/\.(zip|tar|gz|tgz|7z)$/i, '_extracted');
        setDestination((curr) => curr.trim() || defaultExtractDir);
        setStatus('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select archive.');
    }
  };

  const chooseDestination = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({
        title: 'Choose extraction destination',
      });
      if (!result || result.canceled) return;
      const selected = result.filePaths?.[0];
      if (selected) {
        setDestination(selected);
        setStatus('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select destination.');
    }
  };

  const run = async (operation: ZipOperation) => {
    if (loading) return;
    setError('');
    setStatus('');
    setSavedTarget('');

    if (operation === 'zip' && sources.length === 0) {
      setError('Choose at least one file or folder to compress.');
      return;
    }
    if (!archive.trim()) {
      setError('Enter or choose an archive path.');
      return;
    }

    const effectiveDestination =
      operation === 'unzip'
        ? destination.trim() || archive.trim().replace(/\.(zip|tar|gz|tgz|7z)$/i, '_extracted')
        : destination.trim();
    if (operation === 'unzip' && !destination.trim()) {
      setDestination(effectiveDestination);
    }

    playHapticSound('launch');
    setLoading(true);
    setStatus(operation === 'zip' ? 'Creating ZIP archive...' : 'Extracting archive...');
    try {
      const result: any = await window.electronAPI?.utilityZip({
        operation,
        sources,
        archive: archive.trim(),
        destination: effectiveDestination,
      });
      if (!result?.success) throw new Error(result?.error || 'The operation failed.');
      const target =
        operation === 'zip'
          ? result.archivePath || archive.trim()
          : result.destinationDir || effectiveDestination;
      if (operation === 'unzip' && result.destinationDir) {
        setDestination(result.destinationDir);
      }
      setSavedTarget(target);
      setStatus(
        operation === 'zip'
          ? 'ZIP archive created successfully.'
          : `Archive extracted${result.extractedCount ? ` (${result.extractedCount} items)` : ''} successfully.`
      );
    } catch (err) {
      setStatus('');
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.dataTransfer.files?.length) return;
        const dropped: string[] = [];
        for (let i = 0; i < e.dataTransfer.files.length; i++) {
          const p = getFilePathFromDrop(e.dataTransfer.files[i]);
          if (p) dropped.push(p);
        }
        if (dropped.length === 0) return;
        playHapticSound('drop');
        if (mode === 'unzip' || (dropped.length === 1 && /\.(zip|tar|gz|tgz|7z)$/i.test(dropped[0]))) {
          const selected = dropped[0];
          setMode('unzip');
          setArchive(selected);
          const defaultExtractDir = selected.replace(/\.(zip|tar|gz|tgz|7z)$/i, '_extracted');
          setDestination((curr) => curr.trim() || defaultExtractDir);
          setStatus('');
        } else {
          const next = Array.from(new Set([...sources, ...dropped]));
          setSources(next);
          autoSuggestZipPath(next);
          setStatus('');
        }
      }}
      className="flex h-full flex-col overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none"
    >
      {/* Header Navbar (Single-Line Icon Style) */}
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] px-3.5 py-2.5 shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 -ml-1 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Zipper</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void (mode === 'zip' ? chooseSourceFiles() : chooseExistingArchive())}
            disabled={loading}
            title={mode === 'zip' ? 'Add Files' : 'Choose Archive'}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Files className="h-3.5 w-3.5 text-violet-500" />
          </button>
          <button
            type="button"
            onClick={() => void (mode === 'zip' ? chooseSourceFolder() : chooseDestination())}
            disabled={loading}
            title={mode === 'zip' ? 'Add Folder' : 'Choose Destination Folder'}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
          </button>
          {(sources.length > 0 || archive) && (
            <button
              type="button"
              onClick={() => {
                setSources([]);
                setArchive('');
                setDestination('');
                setStatus('');
                setError('');
                playHapticSound('click');
              }}
              title="Reset"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => {
              setMode('zip');
              setError('');
              setStatus('');
              playHapticSound('click');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              mode === 'zip'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Archive className="w-3.5 h-3.5 text-violet-500" />
            <span>Create .ZIP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('unzip');
              setError('');
              setStatus('');
              playHapticSound('click');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              mode === 'unzip'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <PackageOpen className="w-3.5 h-3.5 text-amber-500" />
            <span>Extract Archive</span>
          </button>
        </div>

        {mode === 'zip' ? (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                  Items to Compress ({sources.length})
                </label>
                {sources.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSources([])}
                    className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void chooseSourceFiles()}
                  disabled={loading}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Files className="h-3.5 w-3.5 text-violet-500" />
                  <span>+ Add Files</span>
                </button>
                <button
                  type="button"
                  onClick={() => void chooseSourceFolder()}
                  disabled={loading}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
                  <span>+ Add Folder</span>
                </button>
              </div>

              {sources.length > 0 && (
                <div className="max-h-24 space-y-1 overflow-y-auto rounded-xl bg-white/70 dark:bg-zinc-900/60 border border-black/[0.05] dark:border-white/[0.06] p-2">
                  {sources.map((src) => (
                    <div
                      key={src}
                      className="flex items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-zinc-300"
                    >
                      <span className="truncate" title={src}>
                        {src.split(/[\\/]/).pop() || src}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSources((prev) => prev.filter((item) => item !== src))
                        }
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                Output .ZIP Path
              </label>
              <div className="flex gap-1.5">
                <input
                  value={archive}
                  onChange={(event) => setArchive(event.target.value)}
                  placeholder="D:\path\to\archive.zip"
                  className="min-w-0 flex-1 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => void chooseOutputZipFolder()}
                  disabled={loading}
                  title="Choose output folder"
                  className="rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2.5 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void run('zip')}
              disabled={loading || sources.length === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3 py-2.5 font-semibold text-white hover:bg-violet-600 disabled:opacity-40 transition-colors cursor-pointer"
            >
              {loading && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
              <span>Compress to .ZIP</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void chooseExistingArchive()}
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              <PackageOpen className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>+ Choose Archive (.zip, .tar, .gz, .7z)</span>
            </button>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                Archive File (.zip, .tar, .gz, .7z)
              </label>
              <div className="flex gap-1.5">
                <input
                  value={archive}
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setArchive(nextVal);
                    if (nextVal.trim() && !destination.trim()) {
                      setDestination(
                        nextVal.trim().replace(/\.(zip|tar|gz|tgz|7z)$/i, '_extracted')
                      );
                    }
                  }}
                  placeholder="Select or drop an archive to extract..."
                  className="min-w-0 flex-1 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => void chooseExistingArchive()}
                  disabled={loading}
                  title="Browse for archive file"
                  className="rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2.5 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                Destination Folder (Auto-created if empty)
              </label>
              <div className="flex gap-1.5">
                <input
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  placeholder="Auto: <archive>_extracted"
                  className="min-w-0 flex-1 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => void chooseDestination()}
                  disabled={loading}
                  title="Choose destination folder"
                  className="rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2.5 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void run('unzip')}
              disabled={loading || !archive.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3 py-2.5 font-semibold text-white hover:bg-violet-600 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              {loading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <PackageOpen className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>Extract Archive</span>
            </button>
          </>
        )}

        {status && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-[10px] text-emerald-700 dark:text-emerald-400"
          >
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{status}</span>
            </div>
            {savedTarget && !loading && (
              <button
                type="button"
                onClick={() => void revealInExplorer(savedTarget)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 font-semibold hover:bg-emerald-500/25 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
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

export default ZipperExtension;
