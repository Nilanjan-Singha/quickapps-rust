import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  File,
  FolderOpen,
  Globe,
  PackageOpen,
  Power,
  QrCode,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { UtilityFileEntry } from '../types';
import {
  getFilePathFromDrop,
  openExternalLink,
  playHapticSound,
  revealInExplorer,
} from '../services/electronService';

const ARCHIVE_REGEX = /\.(zip|tar|gz|tgz|7z)$/i;

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return `${val.toFixed(u === 0 ? 0 : 1)} ${units[u]}`;
}

function formatMaskedQuickAppsUrl(rawFolder: string, prefix = 'files'): string {
  const parts = rawFolder
    .replace(/^[A-Za-z]:[\\/]?/, '')
    .split(/[\\/]/)
    .filter(Boolean);
  const slug = parts.slice(-2).join('/') || 'root';
  return `quickapps://${prefix}/${slug}`;
}

const FOLDERVIEW_STATE_KEY = 'quickapps_folderview_active_v1';

export const FolderViewExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  initialDroppedPayload,
}) => {
  const [folder, setFolder] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOLDERVIEW_STATE_KEY) || '{}');
      return saved.folder || '';
    } catch {
      return '';
    }
  });
  const [files, setFiles] = useState<UtilityFileEntry[]>([]);
  const [search, setSearch] = useState('');
  const [serverUrl, setServerUrl] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOLDERVIEW_STATE_KEY) || '{}');
      return saved.serverUrl || '';
    } catch {
      return '';
    }
  });
  const [loading, setLoading] = useState(false);
  const [extractingPath, setExtractingPath] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    const target = serverUrl || (folder ? `file:///${folder.replace(/\\/g, '/')}` : '');
    if (!target || !showQrPanel) return;
    let cancelled = false;
    void QRCode.toDataURL(target, { width: 160, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [serverUrl, folder, showQrPanel]);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const loadFolder = async (targetDir: string) => {
    setLoading(true);
    setError('');
    try {
      setFolder(targetDir);
      const list = (await window.electronAPI?.utilityListFiles(targetDir)) || [];
      setFiles(Array.isArray(list) ? list : []);
      const server: any = await window.electronAPI?.utilityStartServer(targetDir);
      if (server?.success && server.url) {
        const nextUrl = `${server.url}/quickapps`;
        setServerUrl(nextUrl);
        try {
          localStorage.setItem(
            FOLDERVIEW_STATE_KEY,
            JSON.stringify({ folder: targetDir, serverUrl: nextUrl })
          );
        } catch {}
      } else {
        setServerUrl('');
        if (server?.error) setError(server.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect folder.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const firstPath = initialDroppedPayload?.files?.[0];
    if (!firstPath) return;
    if (ARCHIVE_REGEX.test(firstPath)) {
      const parentDir = firstPath.replace(/[\\/][^\\/]+$/, '');
      if (parentDir && parentDir !== firstPath) {
        void loadFolder(parentDir).then(() => {
          setStatusMsg(`Loaded parent folder for ${firstPath.split(/[/\\]/).pop()}`);
        });
        return;
      }
    }
    void loadFolder(firstPath).catch(() => {
      setError('Could not open dropped item as a folder.');
    });
  }, [initialDroppedPayload?.timestamp]);

  const choose = async () => {
    playHapticSound('click');
    const r = await window.electronAPI?.selectFolder({ title: 'Choose folder to preview & serve' });
    const selected = r?.filePaths?.[0];
    if (!selected) return;
    await loadFolder(selected);
  };

  useEffect(() => {
    if (folder && files.length === 0 && !initialDroppedPayload?.files?.[0]) {
      void window.electronAPI?.utilityListFiles(folder).then((list) => {
        if (Array.isArray(list)) setFiles(list);
      });
    }
  }, []);

  const stopServer = async () => {
    playHapticSound('click');
    await window.electronAPI?.utilityStopServer();
    setServerUrl('');
    try {
      localStorage.removeItem(FOLDERVIEW_STATE_KEY);
    } catch {}
  };

  const copyServerLink = async () => {
    if (!serverUrl) return;
    playHapticSound('click');
    await navigator.clipboard.writeText(serverUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleExtractArchive = async (file: UtilityFileEntry) => {
    if (extractingPath) return;
    setExtractingPath(file.path);
    setError('');
    setStatusMsg('');
    playHapticSound('launch');
    try {
      const dest = file.path.replace(ARCHIVE_REGEX, '_extracted');
      const res: any = await window.electronAPI?.utilityZip({
        operation: 'unzip',
        archive: file.path,
        destination: dest,
      });
      if (!res?.success) {
        throw new Error(res?.error || 'Could not extract archive.');
      }
      setStatusMsg(`Extracted ${file.name}`);
      if (folder) {
        const list = (await window.electronAPI?.utilityListFiles(folder)) || [];
        setFiles(Array.isArray(list) ? list : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtractingPath(null);
    }
  };

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? files.filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
      : files;
    return [...list].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [files, search]);

  const handleItemClick = async (file: UtilityFileEntry) => {
    playHapticSound('click');
    if (file.isDirectory) {
      await loadFolder(file.path);
      return;
    }
    if (window.electronAPI?.openPath) {
      await window.electronAPI.openPath(file.path);
    } else if (serverUrl) {
      const rel = file.path
        .slice(folder.length)
        .replace(/^[\\/]+/, '')
        .split(/[\\/]/)
        .map(encodeURIComponent)
        .join('/');
      await openExternalLink(`${serverUrl}/${rel}`);
    }
  };

  const maskedFolderUrl = useMemo(
    () => (folder ? formatMaskedQuickAppsUrl(folder, 'files') : ''),
    [folder]
  );

  const maskedServerUrl = useMemo(
    () => (folder ? formatMaskedQuickAppsUrl(folder, 'share') : ''),
    [folder]
  );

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
        const p = getFilePathFromDrop(e.dataTransfer.files[0]);
        if (p) {
          playHapticSound('drop');
          void loadFolder(p);
        }
      }}
      className="flex flex-col h-full overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none"
    >
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">FolderView</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {files.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-violet-500/15 text-violet-600 dark:text-violet-400 tabular-nums">
              {files.length}
            </span>
          )}
          {serverUrl && (
            <button
              type="button"
              onClick={() => void stopServer()}
              title="Stop background FolderView sharing"
              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void choose()}
            title={folder ? 'Change folder' : 'Choose folder'}
            className="p-1.5 rounded-lg bg-violet-500 text-white hover:bg-violet-600 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          {folder && (
            <button
              type="button"
              onClick={() => void revealInExplorer(folder)}
              title="Open folder in Windows Explorer"
              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Controls & Masked quickapps:// URL Bar */}
      <div className="p-3.5 pb-2 space-y-2 shrink-0">
        {folder && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100/80 dark:bg-zinc-900 px-2.5 py-1.5 text-[10px]">
            <span
              className="truncate font-mono text-slate-600 dark:text-zinc-300"
              title={maskedFolderUrl}
            >
              {maskedFolderUrl}
            </span>
            <button
              type="button"
              onClick={() => void revealInExplorer(folder)}
              title="Open in Windows Explorer"
              className="shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {serverUrl && (
          <div className="flex items-center justify-between gap-1.5 rounded-xl bg-violet-500/10 border border-violet-500/25 px-2.5 py-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => void openExternalLink(serverUrl)}
              className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-violet-600 dark:text-violet-300 font-mono truncate hover:underline cursor-pointer"
              title="Open quickapps file viewer in browser"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{maskedServerUrl}</span>
            </button>
            <button
              type="button"
              onClick={() => void copyServerLink()}
              title="Copy server link"
              className="p-1 rounded text-violet-600 dark:text-violet-300 hover:bg-violet-500/15 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => void stopServer()}
              title="Stop HTTP server"
              className="p-1 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            >
              <Power className="w-3 h-3" />
            </button>
          </div>
        )}

        {files.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2.5 py-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${files.length} items...`}
              className="min-w-0 flex-1 bg-transparent text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
            <span className="truncate">{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg('')}
              className="text-emerald-500 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-2 text-[10px] text-rose-500">
            {error}
          </div>
        )}
      </div>

      {/* File List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 pb-3.5 space-y-1">
        {loading ? (
          <div className="py-10 text-center text-[10px] text-slate-400">
            Scanning folder contents...
          </div>
        ) : !folder ? (
          <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400 dark:text-zinc-500">
            <FolderOpen className="w-8 h-8 mb-2 opacity-40" />
            <p className="font-semibold text-slate-700 dark:text-zinc-300 text-[11px]">
              No folder selected
            </p>
            <p className="mt-0.5 text-[10px]">
              Choose a folder to browse files, extract archives, and share over local LAN.
            </p>
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="py-10 text-center text-[10px] text-slate-400">
            No matching files in this folder.
          </div>
        ) : (
          filteredFiles.slice(0, 300).map((file) => {
            const isArchive = !file.isDirectory && ARCHIVE_REGEX.test(file.name);
            const isExtracting = extractingPath === file.path;
            const relSubpath = file.path
              .slice(folder.length)
              .replace(/^[\\/]+/, '')
              .replace(/\\/g, '/');

            return (
              <div
                key={file.path}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.04] dark:border-white/[0.06] hover:bg-slate-100 dark:hover:bg-zinc-800/80 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => void handleItemClick(file)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                >
                  {file.isDirectory ? (
                    <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                  ) : isArchive ? (
                    <PackageOpen className="w-3.5 h-3.5 shrink-0 text-violet-500" />
                  ) : (
                    <File className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-[11px] text-slate-800 dark:text-zinc-100">
                      {file.name}
                    </div>
                    <div className="truncate font-mono text-[9px] text-slate-400 dark:text-zinc-500">
                      quickapps://{relSubpath}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {isArchive && (
                    <button
                      type="button"
                      disabled={Boolean(extractingPath)}
                      onClick={() => void handleExtractArchive(file)}
                      title={`Extract ${file.name}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300 hover:bg-violet-500/25 text-[9px] font-semibold cursor-pointer"
                    >
                      {isExtracting ? (
                        <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <PackageOpen className="w-2.5 h-2.5" />
                      )}
                      <span>Extract</span>
                    </button>
                  )}
                  <span className="text-[9px] font-mono text-slate-400">
                    {file.isDirectory ? 'DIR' : formatFileSize(file.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void revealInExplorer(file.path)}
                    title="Reveal in Explorer"
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Expandable QR Scanner Bar */}
      {(folder || serverUrl) && (
        <div className="shrink-0 border-t border-black/[0.06] dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0d0e12] px-3.5 py-2 space-y-2">
          {showQrPanel && qrDataUrl && (
            <div className="flex flex-col items-center gap-1.5 py-2 rounded-2xl bg-white dark:bg-[#14151a] border border-black/[0.06] dark:border-white/[0.08]">
              <img src={qrDataUrl} alt="Folder QR Code" className="w-32 h-32 rounded-lg bg-white p-1" />
              <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 truncate max-w-[220px]">
                {serverUrl ? maskedServerUrl : 'Start HTTP Share for LAN scan'}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                setShowQrPanel((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                showQrPanel
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-black border-transparent'
                  : 'bg-white dark:bg-[#14151a] text-slate-700 dark:text-zinc-200 border-black/[0.08] dark:border-white/[0.08]'
              }`}
              title="Toggle QR Code"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{showQrPanel ? 'Hide QR' : 'Scan QR'}</span>
            </button>

            {serverUrl && (
              <button
                type="button"
                onClick={() => void copyServerLink()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#14151a] border border-black/[0.08] dark:border-white/[0.08] text-[10px] text-slate-600 dark:text-zinc-300 cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FolderViewExtension;
