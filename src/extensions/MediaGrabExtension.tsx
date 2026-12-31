import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardPaste,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  FolderOpen,
  Music,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  getFilePathFromDrop,
  playHapticSound,
  revealInExplorer,
} from '../services/electronService';

type MediaMode = 'video' | 'audio';

type DownloadProgress = {
  percent: number;
  downloaded: number;
  total: number;
};

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

export const MediaGrabExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [url, setUrl] = useState('');
  const [destination, setDestination] = useState('Downloads');
  const [mode, setMode] = useState<MediaMode>('video');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [savedPath, setSavedPath] = useState('');
  const activeDownload = useRef(false);
  const cancelRequested = useRef(false);

  useEffect(() => {
    const unsubscribe = window.electronAPI?.onMediaProgress((update) => {
      if (!activeDownload.current) return;
      setProgress({
        percent: Math.min(100, Math.max(0, update.percent)),
        downloaded: update.downloaded,
        total: update.total,
      });
    });
    return () => {
      activeDownload.current = false;
      unsubscribe?.();
    };
  }, []);

  const chooseDestination = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({
        title: 'Choose download / output folder',
      });
      if (!result || result.canceled) return;
      const selected = result.filePaths?.[0];
      if (selected) setDestination(selected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not choose download folder.');
    }
  };

  const pickLocalMediaFile = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFile({
        title: 'Select video or audio file to convert',
        multiple: false,
        filters: [
          {
            name: 'Media Files',
            extensions: [
              'mp4',
              'mkv',
              'webm',
              'mov',
              'avi',
              'm4a',
              'wav',
              'flac',
              'ogg',
              'opus',
              'aac',
              'mp3',
            ],
          },
        ],
      });
      if (!result || result.canceled) return;
      const selected = result.filePaths?.[0];
      if (selected) {
        setUrl(selected);
        if (!selected.toLowerCase().endsWith('.mp3')) {
          setMode('audio');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select media file.');
    }
  };

  const pasteUrl = async () => {
    playHapticSound('click');
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) {
        setUrl(text.trim());
        setError('');
      }
    } catch {
      // ignore
    }
  };

  const isLocalFile =
    /^[a-zA-Z]:[\\/]/.test(url.trim()) ||
    url.trim().startsWith('\\\\') ||
    url.trim().startsWith('/') ||
    url.trim().startsWith('~/');

  const download = async () => {
    if (loading) return;
    const rawUrl = url.trim();
    if (!rawUrl) {
      setError('Enter a video/audio URL or pick a local media file.');
      return;
    }

    let targetInput = rawUrl;
    if (!isLocalFile) {
      const normalizedUrl = !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
      try {
        const parsedUrl = new URL(normalizedUrl);
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
          throw new Error('Enter a valid HTTP/HTTPS URL or pick a local file.');
        }
        targetInput = normalizedUrl;
      } catch {
        setError('Enter a valid HTTP/HTTPS URL or pick a local file.');
        return;
      }
    }

    playHapticSound('launch');
    setError('');
    setStatus(
      isLocalFile
        ? mode === 'audio'
          ? 'Converting file to MP3...'
          : 'Converting file to MP4...'
        : mode === 'audio'
          ? 'Downloading & converting to MP3...'
          : 'Downloading video (MP4)...'
    );
    setProgress({ percent: 4, downloaded: 0, total: 0 });
    setCompleted(false);
    setSavedPath('');
    cancelRequested.current = false;
    activeDownload.current = true;
    setLoading(true);

    try {
      const result: any = await window.electronAPI?.utilityMedia({
        url: targetInput,
        destination: destination.trim() === 'Downloads' ? '' : destination.trim(),
        mode,
      });
      if (!result?.success) throw new Error(result?.error || 'Download failed.');
      setProgress((previous) => ({
        percent: 100,
        downloaded: previous?.total || previous?.downloaded || 0,
        total: previous?.total || previous?.downloaded || 0,
      }));
      setCompleted(true);
      setSavedPath(result.outputPath || result.destination || '');
      setStatus(
        mode === 'audio' ? 'MP3 ready in output folder.' : 'Video saved to folder.'
      );
    } catch (err) {
      if (cancelRequested.current) {
        setStatus('Cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Operation failed.');
        setStatus('');
      }
    } finally {
      activeDownload.current = false;
      setLoading(false);
    }
  };

  const cancel = async () => {
    setError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.cancelMedia();
      if (!result?.success) {
        setError(result?.error || 'Could not cancel.');
        return;
      }
      cancelRequested.current = true;
      activeDownload.current = false;
      setLoading(false);
      setStatus('Cancelled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel.');
    }
  };

  const percent = progress?.percent ?? 0;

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
          const p = getFilePathFromDrop(e.dataTransfer.files[0]);
          if (p) {
            setUrl(p);
            if (!p.toLowerCase().endsWith('.mp3')) setMode('audio');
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
          <span className="font-semibold text-xs truncate">Media Grab</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void pasteUrl()}
            disabled={loading}
            title="Paste URL from clipboard"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void pickLocalMediaFile()}
            disabled={loading}
            title="Select local video/audio file to convert to MP3/MP4"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <FileAudio className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void chooseDestination()}
            disabled={loading}
            title="Choose save folder"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            <FolderOpen className="h-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Media URL or Local File Input */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
            Video/Audio URL or Local File
          </label>
          <div className="flex items-center gap-1.5">
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void download()}
              placeholder="Paste YouTube/X/TikTok URL or pick local file..."
              disabled={loading}
              className="min-w-0 flex-1 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400 focus:ring-1 focus:ring-rose-500/50 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => void pasteUrl()}
              disabled={loading}
              title="Paste URL from clipboard"
              className="inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] p-2 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void pickLocalMediaFile()}
              disabled={loading}
              title="Browse local file to convert to MP3/MP4"
              className="inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] p-2 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <FileAudio className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mode Selector Pills */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
            Output Format
          </label>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode('video');
                playHapticSound('click');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                mode === 'video'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              <Film className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span className="truncate">Video (MP4)</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode('audio');
                playHapticSound('click');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                mode === 'audio'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              <Music className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">Convert to MP3</span>
            </button>
          </div>
        </div>

        {/* Destination Folder */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
            Save Location
          </label>
          <div className="flex items-center gap-1.5">
            <input
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Downloads (default)"
              disabled={loading}
              className="min-w-0 flex-1 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-3 py-2 text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => void chooseDestination()}
              disabled={loading}
              title="Choose download folder"
              className="inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] p-2 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void download()}
            disabled={loading || !url.trim()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2.5 font-semibold text-white whitespace-nowrap hover:bg-rose-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {loading
                ? mode === 'audio'
                  ? 'Converting MP3...'
                  : 'Downloading...'
                : isLocalFile
                  ? mode === 'audio'
                    ? 'Convert File to MP3'
                    : 'Convert File to MP4'
                  : mode === 'audio'
                    ? 'Download as MP3'
                    : 'Download Video (MP4)'}
            </span>
          </button>
          {loading && (
            <button
              type="button"
              onClick={() => void cancel()}
              title="Cancel"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 dark:bg-zinc-800 px-3 py-2.5 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        {/* Progress Card */}
        {(loading || completed) && (
          <div className="space-y-2 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.06] dark:border-white/[0.08] p-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-slate-700 dark:text-zinc-200 truncate">
                {completed ? status || 'Completed' : status || 'Processing...'}
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                {Math.round(percent)}%
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800"
              role="progressbar"
              aria-label="Download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  completed ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>
            {(progress?.downloaded || progress?.total) ? (
              <div className="flex justify-between text-[10px] font-mono text-slate-400 dark:text-zinc-500">
                <span>{formatBytes(progress?.downloaded ?? 0)}</span>
                <span>{progress?.total ? formatBytes(progress.total) : ''}</span>
              </div>
            ) : null}

            {completed && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 truncate">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {savedPath ? savedPath.split(/[\\/]/).pop() : 'Saved to folder'}
                  </span>
                </div>
                {savedPath && (
                  <button
                    type="button"
                    onClick={() => void revealInExplorer(savedPath)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[10px] font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span>Reveal</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {status && !loading && !completed && (
          <p role="status" className="text-[10px] text-slate-500 dark:text-zinc-400">
            {status}
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-2.5 text-[10px] text-rose-600 dark:text-rose-400 whitespace-pre-wrap"
          >
            {error}
          </div>
        )}
      </div>
    </div>
  );
};

export default MediaGrabExtension;
