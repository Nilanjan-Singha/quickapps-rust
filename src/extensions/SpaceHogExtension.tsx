import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  FolderOpen,
  RotateCcw,
  Folder,
  FileText,
  Trash2,
  AlertTriangle,
  Copy,
  Package,
  Check,
  X,
  LayoutGrid,
  List,
  Search,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { SpaceHogFileEntry, SpaceHogScanResult } from '../types';
import {
  pickSystemFolder,
  playHapticSound,
  revealInExplorer,
  scanSpaceHogDirectory,
  spacehogFindDuplicates,
  trashSpaceHogItem,
} from '../services/electronService';

type SpaceHogTab = 'folders' | 'files' | 'dupes' | 'installers';
type SpaceHogViewStyle = 'list' | 'treemap';

function getTreemapColor(name: string, isFolder?: boolean): string {
  if (isFolder) return 'bg-sky-500/80 hover:bg-sky-500 border-sky-300/30';
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mkv', 'mov', 'avi', 'webm'].includes(ext)) {
    return 'bg-rose-500/85 hover:bg-rose-500 border-rose-300/30';
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return 'bg-amber-500/85 hover:bg-amber-500 border-amber-300/30';
  }
  if (['exe', 'msi', 'msix', 'dmg', 'iso'].includes(ext)) {
    return 'bg-purple-500/85 hover:bg-purple-500 border-purple-300/30';
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'psd', 'raw'].includes(ext)) {
    return 'bg-cyan-500/85 hover:bg-cyan-500 border-cyan-300/30';
  }
  if (['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'md'].includes(ext)) {
    return 'bg-emerald-500/85 hover:bg-emerald-500 border-emerald-300/30';
  }
  return 'bg-indigo-500/80 hover:bg-indigo-500 border-indigo-300/30';
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const SpaceHogExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  initialDroppedPayload,
}) => {
  const [targetDir, setTargetDir] = useState<string>(() => {
    const first = initialDroppedPayload?.files?.[0];
    return first || 'downloads';
  });

  useEffect(() => {
    if (initialDroppedPayload?.files?.[0]) {
      setTargetDir(initialDroppedPayload.files[0]);
    }
  }, [initialDroppedPayload?.timestamp]);
  const [scanResult, setScanResult] = useState<SpaceHogScanResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<SpaceHogTab>('files');
  const [viewStyle, setViewStyle] = useState<SpaceHogViewStyle>('treemap');
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<SpaceHogFileEntry | null>(null);
  const [shaDupes, setShaDupes] = useState<{ hash: string; size: number; files: string[] }[]>([]);
  const [scanningDupes, setScanningDupes] = useState(false);

  const runDuplicateScan = useCallback(async () => {
    setScanningDupes(true);
    try {
      const res = await spacehogFindDuplicates(targetDir);
      setShaDupes(res || []);
    } finally {
      setScanningDupes(false);
    }
  }, [targetDir]);

  const runScan = useCallback(async (dir: string) => {
    setLoading(true);
    setConfirmDeleteItem(null);
    try {
      const res = await scanSpaceHogDirectory(dir);
      setScanResult(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runScan(targetDir);
  }, [targetDir, runScan]);

  const handleBrowseFolder = async () => {
    const res = await pickSystemFolder();
    if (!res.canceled && res.filePaths.length > 0) {
      setTargetDir(res.filePaths[0]);
      playHapticSound('click');
    }
  };

  const handleConfirmTrash = async () => {
    if (!confirmDeleteItem) return;
    const targetPath = confirmDeleteItem.path;
    const res = await trashSpaceHogItem(targetPath);
    if (res.success) {
      playHapticSound('launch');
      setScanResult((prev) =>
        prev
          ? {
              ...prev,
              totalSize: Math.max(0, prev.totalSize - confirmDeleteItem.size),
              files: prev.files.filter((f) => f.path !== targetPath),
            }
          : null
      );
      setConfirmDeleteItem(null);
    }
  };

  const dupeFiles = useMemo(
    () => (scanResult?.files || []).filter((f) => f.isDuplicate),
    [scanResult]
  );

  const installerFiles = useMemo(
    () => (scanResult?.files || []).filter((f) => f.isOldInstaller),
    [scanResult]
  );

  const displayedFiles = useMemo(() => {
    if (!scanResult) return [];
    if (activeTab === 'dupes') return dupeFiles;
    if (activeTab === 'installers') return installerFiles;
    return scanResult.files;
  }, [scanResult, activeTab, dupeFiles, installerFiles]);

  const maxFolderSize = useMemo(() => {
    const first = scanResult?.folders?.[0]?.size || 0;
    return Math.max(1, first);
  }, [scanResult]);

  const maxFileSize = useMemo(() => {
    const first = displayedFiles[0]?.size || 0;
    return Math.max(1, first);
  }, [displayedFiles]);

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
          <span className="font-semibold text-xs truncate">SpaceHog</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 tabular-nums">
            {scanResult ? formatBytes(scanResult.totalSize) : '...'}
          </span>
          <button
            type="button"
            title="Pick folder to scan"
            onClick={handleBrowseFolder}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Rescan"
            onClick={() => void runScan(targetDir)}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Preset Directories */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
          {(['downloads', 'desktop', 'documents'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setTargetDir(preset);
                playHapticSound('click');
              }}
              className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold capitalize transition-all cursor-pointer ${
                targetDir === preset
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              {preset === 'documents' ? 'Docs' : preset}
            </button>
          ))}
        </div>

        {/* View Tabs: Folders, Files, Dupes, Installers + List/Treemap Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-slate-100/80 dark:bg-zinc-900/60">
            {(
              [
                { id: 'files', label: 'Files' },
                { id: 'folders', label: 'Folders' },
                { id: 'dupes', label: `Dupes (${shaDupes.length || dupeFiles.length})` },
                { id: 'installers', label: `Setup (${installerFiles.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`py-1 px-1 rounded-md text-[9px] font-semibold truncate transition-colors cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab !== 'dupes' && (
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100/80 dark:bg-zinc-900/60 shrink-0">
              <button
                type="button"
                title="WizTree Treemap Boxes"
                onClick={() => {
                  setViewStyle('treemap');
                  playHapticSound('click');
                }}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  viewStyle === 'treemap'
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="List Cards"
                onClick={() => {
                  setViewStyle('list');
                  playHapticSound('click');
                }}
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  viewStyle === 'list'
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <List className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Safety Confirmation Dialog Before Deleting Anything */}
        {confirmDeleteItem && (
          <div className="p-2.5 rounded-2xl bg-rose-500/10 dark:bg-rose-500/15 border border-rose-500/30 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-semibold text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Move to Recycle Bin?</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-1.5 rounded-lg bg-white/80 dark:bg-zinc-900/80 text-[10px] font-mono">
              <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {confirmDeleteItem.name}
              </div>
              <div className="text-rose-500 font-bold">
                {formatBytes(confirmDeleteItem.size)}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="flex-1 py-1.5 rounded-xl text-[10px] font-semibold bg-white/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmTrash()}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-xl text-[10px] font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Confirm Trash</span>
              </button>
            </div>
          </div>
        )}

        {/* Duplicates Finder View */}
        {activeTab === 'dupes' ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={scanningDupes}
              onClick={() => void runDuplicateScan()}
              className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Search className={`w-3.5 h-3.5 ${scanningDupes ? 'animate-pulse' : ''}`} />
              <span>{scanningDupes ? 'Hashing Files (SHA-256)...' : 'Find Exact Duplicate Files'}</span>
            </button>

            {shaDupes.length > 0 ? (
              <div className="space-y-1.5">
                {shaDupes.map((group) => (
                  <div
                    key={group.hash}
                    className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-amber-500/30 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-amber-600 dark:text-amber-400">
                        {group.files.length} identical copies
                      </span>
                      <span className="font-mono font-bold text-slate-700 dark:text-zinc-200">
                        {formatBytes(group.size)} each
                      </span>
                    </div>
                    {group.files.map((fp) => {
                      const fname = fp.split(/[/\\]/).pop() || fp;
                      return (
                        <div
                          key={fp}
                          className="flex items-center justify-between gap-1.5 text-[10px] py-0.5 px-1.5 rounded-lg bg-slate-100/70 dark:bg-zinc-800/70"
                        >
                          <span
                            onClick={() => void revealInExplorer(fp)}
                            title={fp}
                            className="truncate text-slate-700 dark:text-zinc-200 cursor-pointer hover:underline flex-1"
                          >
                            {fname}
                          </span>
                          <button
                            type="button"
                            title="Move duplicate to Recycle Bin"
                            onClick={() =>
                              setConfirmDeleteItem({
                                name: fname,
                                path: fp,
                                size: group.size,
                                modifiedAt: 0,
                                isDuplicate: true,
                                isOldInstaller: false,
                              })
                            }
                            className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[10px] text-slate-400 dark:text-zinc-500 text-center py-4">
                {scanningDupes
                  ? 'Scanning file hashes...'
                  : 'Click "Find Exact Duplicate Files" to detect byte-identical files.'}
              </div>
            )}
          </div>
        ) : viewStyle === 'treemap' ? (
          /* WizTree-Style Colored Treemap Boxes */
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1 min-h-[210px] p-1 rounded-2xl bg-slate-950/5 dark:bg-black/40 border border-black/[0.06] dark:border-white/[0.08]">
              {(activeTab === 'folders' ? scanResult?.folders || [] : displayedFiles)
                .slice(0, 24)
                .map((item) => {
                  const isFolder = activeTab === 'folders';
                  const maxRef = isFolder ? maxFolderSize : maxFileSize;
                  const ratio = Math.max(0.08, item.size / (maxRef || 1));
                  const flexBasis = Math.max(22, Math.min(96, Math.round(ratio * 100)));
                  const heightPx = Math.max(40, Math.min(92, Math.round(38 + ratio * 54)));
                  return (
                    <div
                      key={item.path}
                      onClick={() => {
                        if (isFolder) {
                          setTargetDir(item.path);
                          setActiveTab('files');
                        } else {
                          void revealInExplorer(item.path);
                        }
                        playHapticSound('click');
                      }}
                      title={`${item.name} — ${formatBytes(item.size)}\nClick to ${isFolder ? 'open folder' : 'reveal in Explorer'}`}
                      style={{
                        flexGrow: Math.max(1, Math.round(ratio * 10)),
                        flexBasis: `${flexBasis}%`,
                        minHeight: `${heightPx}px`,
                      }}
                      className={`p-2 rounded-lg border text-white flex flex-col justify-between overflow-hidden cursor-pointer transition-transform active:scale-[0.98] ${getTreemapColor(
                        item.name,
                        isFolder
                      )}`}
                    >
                      <span className="text-[10px] font-semibold leading-tight truncate drop-shadow-xs">
                        {item.name}
                      </span>
                      <span className="text-[9px] font-mono font-bold opacity-90 tabular-nums">
                        {formatBytes(item.size)}
                      </span>
                    </div>
                  );
                })}
            </div>
            <div className="flex flex-wrap items-center gap-2 px-1 text-[9px] text-slate-400 dark:text-zinc-500">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-rose-500" />Video</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-amber-500" />Archive</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-purple-500" />Setup</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-cyan-500" />Image</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-emerald-500" />Doc</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-xs bg-sky-500" />Folder</span>
            </div>
          </div>
        ) : activeTab === 'folders' ? (
          /* Ranked Folders List View */
          <div className="space-y-1.5">
            {(scanResult?.folders || []).map((folder) => {
              const pct = Math.min(100, Math.max(4, Math.round((folder.size / maxFolderSize) * 100)));
              return (
                <div
                  key={folder.path}
                  onClick={() => {
                    setTargetDir(folder.path);
                    setActiveTab('files');
                    playHapticSound('click');
                  }}
                  title={`Click to drill into ${folder.name}`}
                  className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] space-y-1.5 cursor-pointer hover:border-black/20 dark:hover:border-white/20 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="font-medium text-slate-800 dark:text-zinc-100 truncate">
                        {folder.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-slate-700 dark:text-zinc-200 shrink-0 tabular-nums">
                      {formatBytes(folder.size)}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-slate-200/70 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Ranked Files / Duplicates / Old Installers View */
          <div className="space-y-1.5">
            {displayedFiles.map((file) => {
              const pct = Math.min(100, Math.max(4, Math.round((file.size / maxFileSize) * 100)));
              return (
                <div
                  key={file.path}
                  className="p-2 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400 shrink-0" />
                      <span
                        className="font-medium text-slate-800 dark:text-zinc-100 truncate"
                        title={file.path}
                      >
                        {file.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {file.isDuplicate && (
                        <span
                          title="Duplicate candidate"
                          className="p-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        >
                          <Copy className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {file.isOldInstaller && (
                        <span
                          title="Old installer / archive"
                          className="p-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-400"
                        >
                          <Package className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="text-[10px] font-mono font-bold text-slate-700 dark:text-zinc-200 tabular-nums">
                        {formatBytes(file.size)}
                      </span>
                      <button
                        type="button"
                        title="Reveal in Explorer"
                        onClick={() => void revealInExplorer(file.path)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete (Requires confirmation)"
                        onClick={() => {
                          setConfirmDeleteItem(file);
                          playHapticSound('click');
                        }}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-1 rounded-full bg-slate-200/70 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        file.isOldInstaller
                          ? 'bg-purple-500'
                          : file.isDuplicate
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default SpaceHogExtension;
