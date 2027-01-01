 import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  Folder,
  FileText,
  FileSpreadsheet,
  Presentation,
  Image as ImageIcon,
  Film,
  Archive,
  File,
  Search,
  RotateCcw,
  KeyRound,
  ExternalLink,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ProviderLogo } from '../components/ProviderLogo';
import {
  CloudDriveAccountSession,
  CloudDriveFileItem,
  CloudDriveProvider,
  CloudFileKind,
} from '../types';
import {
  connectCloudDriveAccount,
  disconnectCloudDriveAccount,
  fetchCloudDriveFiles,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

const STORAGE_DRIVES_KEY = 'quickapps_ext_cloud_drives_v1';
const STORAGE_DRIVE_SCOPE_KEY = 'quickapps_ext_cloud_drive_scope_v1';

type FileFilterTab = 'all' | 'folder' | 'document' | 'spreadsheet' | 'pdf' | 'media';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatShortDate(isoOrStr: string): string {
  const ms = Date.parse(isoOrStr);
  if (isNaN(ms)) return isoOrStr.slice(0, 12);
  const diffMin = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function renderFileKindIcon(kind: CloudFileKind) {
  switch (kind) {
    case 'folder':
      return <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case 'document':
      return <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    case 'spreadsheet':
      return <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    case 'presentation':
      return <Presentation className="w-3.5 h-3.5 text-orange-400 shrink-0" />;
    case 'pdf':
      return <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
    case 'video':
      return <Film className="w-3.5 h-3.5 text-pink-400 shrink-0" />;
    case 'archive':
      return <Archive className="w-3.5 h-3.5 text-yellow-500 shrink-0" />;
    default:
      return <File className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400 shrink-0" />;
  }
}

export const DriveExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [accounts, setAccounts] = useState<CloudDriveAccountSession[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_DRIVES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((a) => a && typeof a.email === 'string' && !a.error && a.ok !== false && Array.isArray(a.files));
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  // 'all' searches and views across ALL connected Google Drive + Microsoft OneDrive accounts
  const [selectedScope, setSelectedScope] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_DRIVE_SCOPE_KEY) || 'all';
    } catch {
      return 'all';
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [fileFilter, setFileFilter] = useState<FileFilterTab>('all');
  const [connectingProvider, setConnectingProvider] = useState<CloudDriveProvider | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showTokenDrawer, setShowTokenDrawer] = useState(false);
  const [oauthProvider, setOauthProvider] = useState<CloudDriveProvider>('gdrive');
  const [oauthEmailInput, setOauthEmailInput] = useState('');
  const [oauthTokenInput, setOauthTokenInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DRIVES_KEY, JSON.stringify(accounts));
      if (accounts.length > 0) {
        void window.electronAPI?.setStore?.(STORAGE_DRIVES_KEY, accounts);
      }
    } catch {
      // ignore
    }
  }, [accounts]);

  useEffect(() => {
    if (accounts.length === 0 && window.electronAPI?.getStore) {
      void window.electronAPI.getStore(STORAGE_DRIVES_KEY).then((saved: any) => {
        if (Array.isArray(saved)) {
          const valid = saved.filter((a) => a && typeof a.email === 'string' && !a.error && a.ok !== false && Array.isArray(a.files));
          if (valid.length > 0) {
            setAccounts((prev) => (prev.length === 0 ? valid : prev));
          }
        }
      });
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DRIVE_SCOPE_KEY, selectedScope);
    } catch {
      // ignore
    }
  }, [selectedScope]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2400);
  };

  const upsertAccount = (sessionData: CloudDriveAccountSession) => {
    setAccounts((prev) => {
      const existingIdx = prev.findIndex(
        (a) =>
          a.id === sessionData.id ||
          (!sessionData.email.startsWith('connected@') &&
            a.email.toLowerCase() === sessionData.email.toLowerCase() &&
            a.provider === sessionData.provider)
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        // Merge new files with previously cached files so search index stays rich
        const existingFiles = next[existingIdx].files || [];
        const mergedMap = new Map<string, CloudDriveFileItem>();
        for (const f of sessionData.files) mergedMap.set(f.id, f);
        for (const f of existingFiles) {
          if (!mergedMap.has(f.id)) mergedMap.set(f.id, f);
        }
        next[existingIdx] = {
          ...next[existingIdx],
          ...sessionData,
          accessToken: sessionData.accessToken || next[existingIdx].accessToken,
          refreshToken: sessionData.refreshToken || next[existingIdx].refreshToken,
          files: Array.from(mergedMap.values()),
        };
        return next;
      }
      return [...prev, sessionData];
    });
  };

  const handleConnectDrive = async (provider: CloudDriveProvider) => {
    if (connectingProvider) return;
    setConnectingProvider(provider);
    playHapticSound('click');

    try {
      const partition = `persist:quickapps-${provider}-${Date.now()}`;
      const connected: any = await connectCloudDriveAccount(provider, partition);
      if (connected && !connected.error && typeof connected.email === 'string' && Array.isArray(connected.files)) {
        upsertAccount(connected);
        playHapticSound('launch');
        flashStatus(
          `Connected ${provider === 'gdrive' ? 'Google Drive' : 'OneDrive'} (${connected.email})`
        );
      } else {
        setOauthProvider(provider);
        setShowTokenDrawer(true);
        if (connected?.error) flashStatus(connected.error);
      }
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleConnectOAuthToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = oauthTokenInput.trim();
    const email =
      oauthEmailInput.trim() ||
      (oauthProvider === 'gdrive' ? 'user@gmail.com' : 'user@outlook.com');
    if (!token) return;

    setIsSyncing(true);
    playHapticSound('click');
    try {
      const partition = `persist:quickapps-${oauthProvider}-oauth-${Date.now()}`;
      const synced: any = await fetchCloudDriveFiles({
        partition,
        provider: oauthProvider,
        accessToken: token,
        email,
        name: email.split('@')[0],
      });
      if (synced && !synced.error && typeof synced.email === 'string' && Array.isArray(synced.files)) {
        upsertAccount(synced);
        setShowTokenDrawer(false);
        setOauthTokenInput('');
        setOauthEmailInput('');
        playHapticSound('launch');
        flashStatus(`Synced ${synced.files.length} files from ${synced.email}`);
      } else {
        flashStatus(synced?.error || 'Could not sync Drive. Check token & Drive scope.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncAllDrives = async (customQuery?: string) => {
    if (accounts.length === 0 || isSyncing) return;
    setIsSyncing(true);
    playHapticSound('click');

    try {
      const targets =
        selectedScope === 'all'
          ? accounts
          : accounts.filter((a) => a.id === selectedScope);

      let syncedAny = false;
      await Promise.all(
        targets.map(async (acc) => {
          const updated = await fetchCloudDriveFiles({
            partition: acc.partition,
            provider: acc.provider,
            accessToken: acc.accessToken,
            refreshToken: acc.refreshToken,
            email: acc.email,
            name: acc.name,
            query: customQuery?.trim() || undefined,
          });
          if (updated) {
            syncedAny = true;
            upsertAccount(updated);
          }
        })
      );
      flashStatus(
        !syncedAny
          ? 'Offline • Showing cached drive files'
          : customQuery?.trim()
            ? `Searched "${customQuery.trim()}" across ${targets.length} drive(s)`
            : `Synced ${targets.length} drive(s)`
      );
    } catch {
      flashStatus('Offline • Showing cached drive files');
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const onOnline = () => {
      if (accounts.length > 0 && !isSyncing) {
        void handleSyncAllDrives();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [accounts.length, isSyncing, selectedScope]);

  const handleRemoveAccount = async (acc: CloudDriveAccountSession, e: React.MouseEvent) => {
    e.stopPropagation();
    playHapticSound('click');
    await disconnectCloudDriveAccount(acc.partition);
    setAccounts((prev) => {
      const remaining = prev.filter((item) => item.id !== acc.id);
      if (selectedScope === acc.id) {
        setSelectedScope('all');
      }
      return remaining;
    });
  };

  // Unified quick search across all connected Google Drive & Microsoft OneDrive accounts
  const unifiedFiles = useMemo(() => {
    const scopedAccounts =
      selectedScope === 'all'
        ? accounts
        : accounts.filter((a) => a.id === selectedScope);

    const allItems: CloudDriveFileItem[] = [];
    for (const acc of scopedAccounts) {
      for (const file of acc.files || []) {
        allItems.push({
          ...file,
          accountId: acc.id,
          accountEmail: acc.email,
          provider: acc.provider,
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    return allItems
      .filter((item) => {
        if (fileFilter !== 'all') {
          if (fileFilter === 'media') {
            if (item.kind !== 'image' && item.kind !== 'video') return false;
          } else if (item.kind !== fileFilter) {
            return false;
          }
        }

        if (tokens.length === 0) return true;
        const haystack = `${item.name} ${item.kind} ${item.accountEmail} ${
          item.provider === 'gdrive' ? 'google drive gdrive' : 'microsoft onedrive'
        }`.toLowerCase();

        return tokens.every((tok) => haystack.includes(tok));
      })
      .sort((a, b) => {
        if (q) {
          const aStarts = a.name.toLowerCase().startsWith(q) ? 1 : 0;
          const bStarts = b.name.toLowerCase().startsWith(q) ? 1 : 0;
          if (aStarts !== bStarts) return bStarts - aStarts;
        }
        const tA = Date.parse(a.modifiedTime) || 0;
        const tB = Date.parse(b.modifiedTime) || 0;
        return tB - tA;
      });
  }, [accounts, selectedScope, searchQuery, fileFilter]);

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Drive</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {accounts.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums">
              {unifiedFiles.length}
            </span>
          )}
          <button
            type="button"
            title="Connect Google Drive"
            onClick={() => void handleConnectDrive('gdrive')}
            disabled={Boolean(connectingProvider)}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="google" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Connect Microsoft OneDrive"
            onClick={() => void handleConnectDrive('onedrive')}
            disabled={Boolean(connectingProvider)}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="microsoft" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="OAuth Token / API Key"
            onClick={() => {
              setShowTokenDrawer((v) => !v);
              playHapticSound('click');
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showTokenDrawer
                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          {accounts.length > 0 && (
            <button
              type="button"
              title="Sync All Connected Drives"
              onClick={() => void handleSyncAllDrives()}
              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Quick Search Bar Across All Drives */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQuery.trim() && accounts.length > 0) {
              void handleSyncAllDrives(searchQuery.trim());
            }
          }}
          className="relative flex items-center"
        >
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Quick search files across all Google & OneDrive..."
            className="w-full pl-8 pr-16 py-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-black/20 dark:focus:border-white/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-12 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="submit"
            disabled={accounts.length === 0 || isSyncing}
            title="Live cloud search across connected drives"
            className="absolute right-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[9px] font-semibold text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 cursor-pointer"
          >
            Find
          </button>
        </form>

        {/* Connected Drives Switcher (All Drives + Individual Accounts) */}
        {accounts.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedScope('all');
                playHapticSound('click');
              }}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold shrink-0 transition-all cursor-pointer border ${
                selectedScope === 'all'
                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-xs'
                  : 'bg-slate-100 dark:bg-zinc-900/80 text-slate-600 dark:text-zinc-400 border-black/[0.04] dark:border-white/[0.05] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All Drives ({accounts.length})
            </button>

            {accounts.map((acc) => {
              const isSelected = selectedScope === acc.id;
              const isOneDrive = acc.provider === 'onedrive';
              return (
                <div
                  key={acc.id}
                  onClick={() => {
                    setSelectedScope(acc.id);
                    playHapticSound('click');
                  }}
                  className={`group flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg text-[10px] font-semibold shrink-0 transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-xs'
                      : 'bg-slate-100 dark:bg-zinc-900/80 text-slate-600 dark:text-zinc-400 border-black/[0.04] dark:border-white/[0.05] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${
                      isOneDrive ? 'bg-sky-500/20' : 'bg-emerald-500/20'
                    }`}
                  >
                    <ProviderLogo provider={isOneDrive ? 'onedrive' : 'gdrive'} className="w-3 h-3" />
                  </span>
                  <span className="truncate max-w-[105px]">{acc.email}</span>
                  <button
                    type="button"
                    title="Disconnect drive"
                    onClick={(e) => void handleRemoveAccount(acc, e)}
                    className="opacity-60 hover:opacity-100 p-0.5 rounded hover:text-rose-400 transition-opacity cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* File Type Filter Bar */}
        {accounts.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'folder', label: 'Folders' },
                { id: 'document', label: 'Docs' },
                { id: 'spreadsheet', label: 'Sheets' },
                { id: 'pdf', label: 'PDFs' },
                { id: 'media', label: 'Media' },
              ] as Array<{ id: FileFilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFileFilter(tab.id);
                  playHapticSound('click');
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-medium shrink-0 transition-all cursor-pointer ${
                  fileFilter === tab.id
                    ? 'bg-slate-800 text-white dark:bg-zinc-200 dark:text-zinc-900 font-semibold'
                    : 'text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* OAuth Token Config Drawer */}
        {showTokenDrawer && (
          <form
            onSubmit={handleConnectOAuthToken}
            className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-600 dark:text-zinc-300">
                Cloud Drive OAuth Token (Optional)
              </span>
              <button
                type="button"
                onClick={() => setShowTokenDrawer(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(['gdrive', 'onedrive'] as CloudDriveProvider[]).map((prov) => (
                <button
                  key={prov}
                  type="button"
                  onClick={() => setOauthProvider(prov)}
                  className={`py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                    oauthProvider === prov
                      ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  {prov === 'gdrive' ? 'Google Drive' : 'Microsoft OneDrive'}
                </button>
              ))}
            </div>
            <input
              type="email"
              value={oauthEmailInput}
              onChange={(e) => setOauthEmailInput(e.target.value)}
              placeholder={
                oauthProvider === 'gdrive'
                  ? 'Account email (name@gmail.com)'
                  : 'Account email (name@outlook.com)'
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <input
              type="password"
              value={oauthTokenInput}
              onChange={(e) => setOauthTokenInput(e.target.value)}
              placeholder={
                oauthProvider === 'gdrive'
                  ? 'Google Drive Bearer Token (ya29...)'
                  : 'Microsoft Graph Bearer Token (EwB...)'
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[11px] font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!oauthTokenInput.trim() || isSyncing}
              className="w-full py-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              {isSyncing ? 'Syncing Drive...' : 'Connect Drive via OAuth'}
            </button>
          </form>
        )}

        {statusMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Empty State: No Connected Drives */}
        {accounts.length === 0 ? (
          <div className="py-7 px-3 text-center space-y-3 rounded-2xl border border-dashed border-black/10 dark:border-white/15 bg-white/50 dark:bg-zinc-900/40">
            <div className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center mx-auto">
              <Cloud className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                Connect Google Drive & OneDrive
              </div>
              <div className="text-[10px] text-slate-400 dark:text-zinc-500">
                Browse files & quick-search across all your cloud drives at once
              </div>
            </div>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => void handleConnectDrive('gdrive')}
                disabled={Boolean(connectingProvider)}
                className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {connectingProvider === 'gdrive'
                  ? 'Waiting for Google Drive Sign-In...'
                  : 'Connect Google Drive'}
              </button>
              <button
                type="button"
                onClick={() => void handleConnectDrive('onedrive')}
                disabled={Boolean(connectingProvider)}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 text-slate-800 dark:bg-zinc-800 dark:text-zinc-100 border border-black/[0.06] dark:border-white/[0.08] font-semibold text-[11px] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {connectingProvider === 'onedrive'
                  ? 'Waiting for Microsoft OneDrive Sign-In...'
                  : 'Connect Microsoft OneDrive'}
              </button>
            </div>
          </div>
        ) : unifiedFiles.length === 0 ? (
          <div className="py-9 text-center space-y-2">
            <Folder className="w-6 h-6 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              {searchQuery
                ? `No matching files for "${searchQuery}"`
                : 'No files indexed yet'}
            </div>
            <button
              type="button"
              onClick={() => void handleSyncAllDrives(searchQuery)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold cursor-pointer"
            >
              {isSyncing ? 'Searching Cloud Drives...' : 'Search Live on Cloud'}
            </button>
          </div>
        ) : (
          /* Unified Drive Files List */
          <div className="space-y-1.5">
            {unifiedFiles.map((file) => {
              const isOneDrive = file.provider === 'onedrive';
              const uniqueKey = `${file.accountId}-${file.id}`;
              return (
                <div
                  key={uniqueKey}
                  onClick={() => {
                    playHapticSound('launch');
                    void openExternalLink(file.webViewLink);
                  }}
                  className="group flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-zinc-800/90 flex items-center justify-center shrink-0">
                      {renderFileKindIcon(file.kind)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[11px] text-slate-900 dark:text-white truncate">
                        {file.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] text-slate-400 dark:text-zinc-500 truncate">
                        <span
                          className={`px-1 py-0.2 rounded font-bold uppercase ${
                            isOneDrive
                              ? 'bg-sky-500/15 text-sky-500 dark:text-sky-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isOneDrive ? 'OneDrive' : 'GDrive'}
                        </span>
                        <span className="truncate max-w-[110px]">{file.accountEmail}</span>
                        {file.size ? <span>• {formatBytes(file.size)}</span> : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[9px] font-mono text-slate-400 dark:text-zinc-500 mr-0.5">
                      {formatShortDate(file.modifiedTime)}
                    </span>
                    <button
                      type="button"
                      title="Copy file link"
                      onClick={(e) => {
                        e.stopPropagation();
                        void navigator.clipboard.writeText(file.webViewLink);
                        setCopiedId(uniqueKey);
                        playHapticSound('click');
                        setTimeout(
                          () => setCopiedId((c) => (c === uniqueKey ? null : c)),
                          1500
                        );
                      }}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      {copiedId === uniqueKey ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors" />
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

export default DriveExtension;
