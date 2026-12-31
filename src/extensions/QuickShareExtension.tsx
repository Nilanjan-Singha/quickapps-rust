import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Share2,
  Upload,
  FileText,
  Radio,
  Clipboard,
  Mail,
  FolderOpen,
  Check,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  getFilePathFromDrop,
  pickSystemFile,
  playHapticSound,
  triggerNativeWindowsShare,
} from '../services/electronService';

interface SharedHistoryItem {
  id: string;
  label: string;
  type: 'file' | 'link' | 'text';
  target: string;
  timestamp: number;
}

const STORAGE_KEY = 'quickapps_ext_quickshare_v1';

export const QuickShareExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [selectedFilePath, setSelectedFilePath] = useState<string>('');
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [shareText, setShareText] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [history, setHistory] = useState<SharedHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignore
    }
  }, [history]);

  const showStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? '' : curr));
    }, 2200);
  };

  const addHistory = (label: string, type: 'file' | 'link' | 'text', target: string) => {
    const entry: SharedHistoryItem = {
      id: `sh-${Date.now()}`,
      label,
      type,
      target,
      timestamp: Date.now(),
    };
    setHistory((prev) => [entry, ...prev.filter((p) => p.target !== target)].slice(0, 4));
  };

  const handlePickFile = async () => {
    const res = await pickSystemFile();
    if (!res.canceled && res.filePaths.length > 0) {
      const p = res.filePaths[0];
      const n = res.names[0] || p.split(/[/\\]/).pop() || 'File';
      setSelectedFilePath(p);
      setSelectedFileName(n);
      playHapticSound('click');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      const filePath = getFilePathFromDrop(file) || file.name;
      setSelectedFilePath(filePath);
      setSelectedFileName(file.name);
      playHapticSound('drop');
      return;
    }

    const droppedText =
      e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    if (droppedText) {
      setShareText(droppedText);
      playHapticSound('drop');
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setShareText(clip);
        playHapticSound('click');
      }
    } catch {
      // ignore
    }
  };

  const executeShare = async (
    mode: 'share-sheet' | 'nearby-settings' | 'clipboard-file' | 'explorer-select' | 'mailto'
  ) => {
    playHapticSound('launch');

    const isUrl = /^https?:\/\//i.test(shareText.trim());
    const res = await triggerNativeWindowsShare({
      title: selectedFileName || (isUrl ? 'Shared Link' : 'quickapps Share'),
      text: !isUrl && shareText.trim() ? shareText.trim() : undefined,
      url: isUrl ? shareText.trim() : undefined,
      filePath: selectedFilePath || undefined,
      mode,
    });

    showStatus(res.message);

    if (selectedFilePath) {
      addHistory(selectedFileName || selectedFilePath, 'file', selectedFilePath);
    } else if (shareText.trim()) {
      addHistory(
        shareText.trim().slice(0, 32),
        isUrl ? 'link' : 'text',
        shareText.trim()
      );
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
          <span className="font-semibold text-xs truncate">QuickShare</span>
        </button>

        <button
          type="button"
          title="Paste Clipboard"
          onClick={handlePasteClipboard}
          className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
        >
          <Clipboard className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Compact File Dropzone / Picker */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`p-3 rounded-2xl border-2 border-dashed transition-all text-center ${
            isDragOver
              ? 'border-sky-500 bg-sky-500/10'
              : 'border-black/10 dark:border-white/15 bg-white/70 dark:bg-zinc-900/70'
          }`}
        >
          {selectedFilePath ? (
            <div className="flex items-center justify-between gap-2 text-left">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-slate-900 text-white dark:bg-zinc-800 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                    {selectedFileName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                title="Clear file"
                onClick={() => {
                  setSelectedFilePath('');
                  setSelectedFileName('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              title="Browse or drop file"
              onClick={handlePickFile}
              className="w-full flex flex-col items-center justify-center py-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-slate-600 dark:text-zinc-300 mb-1" />
              <span className="font-medium text-slate-600 dark:text-zinc-300 text-[11px]">
                Select or drop file
              </span>
            </button>
          )}
        </div>

        {/* Text / Link Input */}
        <textarea
          rows={2}
          value={shareText}
          onChange={(e) => setShareText(e.target.value)}
          placeholder="Link or text..."
          className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-100/80 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none resize-none"
        />

        {statusMessage && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{statusMessage}</span>
          </div>
        )}

        {/* Icon Action Grid with Hover Labels Above Icon */}
        <div className="grid grid-cols-5 gap-1.5 pt-2">
          <button
            type="button"
            title="Share"
            disabled={!selectedFilePath && !shareText.trim()}
            onClick={() => void executeShare('share-sheet')}
            className="group relative z-10 hover:z-50 aspect-square rounded-xl flex items-center justify-center bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-35 transition-all hover:scale-105 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[9px] font-semibold whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              Share
            </span>
          </button>

          <button
            type="button"
            title="Nearby Share"
            onClick={() => void executeShare('nearby-settings')}
            className="group relative z-10 hover:z-50 aspect-square rounded-xl flex items-center justify-center bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] text-sky-500 transition-all hover:scale-105 cursor-pointer"
          >
            <Radio className="w-4 h-4" />
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[9px] font-semibold whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              Nearby
            </span>
          </button>

          <button
            type="button"
            title="Copy to Clipboard"
            disabled={!selectedFilePath && !shareText.trim()}
            onClick={() => void executeShare('clipboard-file')}
            className="group relative z-10 hover:z-50 aspect-square rounded-xl flex items-center justify-center bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] text-amber-500 disabled:opacity-35 transition-all hover:scale-105 cursor-pointer"
          >
            <Clipboard className="w-4 h-4" />
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[9px] font-semibold whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              Copy
            </span>
          </button>

          <button
            type="button"
            title="Mail"
            disabled={!selectedFilePath && !shareText.trim()}
            onClick={() => void executeShare('mailto')}
            className="group relative z-10 hover:z-50 aspect-square rounded-xl flex items-center justify-center bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] text-purple-500 disabled:opacity-35 transition-all hover:scale-105 cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[9px] font-semibold whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              Mail
            </span>
          </button>

          <button
            type="button"
            title="Reveal in Explorer"
            disabled={!selectedFilePath}
            onClick={() => void executeShare('explorer-select')}
            className="group relative z-10 hover:z-50 aspect-square rounded-xl flex items-center justify-center bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] text-emerald-500 disabled:opacity-35 transition-all hover:scale-105 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-50 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[9px] font-semibold whitespace-nowrap shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              Explorer
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuickShareExtension;
