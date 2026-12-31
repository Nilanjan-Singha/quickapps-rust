import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  ExternalLink,
  FileAudio,
  FolderOpen,
  FolderPlus,
  KeyRound,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { MusicProvider } from '../types';
import { ExtensionComponentProps } from './types';
import { ProviderLogo } from '../components/ProviderLogo';
import {
  connectMusicStreamingAccount,
  disconnectMusicStreamingAccount,
  fetchMusicStreamingPlaylists,
  getFilePathFromDrop,
  importMusicPlaylistUrl,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';
import { PlayableMusicEntry, useMusicPlayer } from '../services/musicPlayerService';

const AUDIO_EXTENSIONS = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;

const gradients = [
  'from-emerald-700 to-teal-950',
  'from-violet-700 to-purple-950',
  'from-rose-700 to-orange-950',
  'from-blue-700 to-indigo-950',
  'from-amber-600 to-red-950',
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

type ScopeFilter = 'all' | 'local' | 'spotify' | 'youtube';

export const QuickMusicExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const {
    folders,
    customTracks,
    accounts,
    playlists,
    files,
    currentIndex,
    currentTrack,
    playing,
    loading,
    resolvingStream,
    duration,
    currentTime,
    volume,
    shuffle,
    repeatOne,
    error: playerError,
    playTrackByPath,
    togglePlayback,
    playNext,
    playPrevious,
    seek,
    setVolume,
    setShuffle,
    setRepeatOne,
    setFolders,
    setCustomTracks,
    setAccounts,
    setPlaylists,
  } = useMusicPlayer();

  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('all');
  const [showFolders, setShowFolders] = useState(false);
  const [showTokenDrawer, setShowTokenDrawer] = useState(false);
  const [tokenProvider, setTokenProvider] = useState<MusicProvider>('spotify');
  const [tokenEmail, setTokenEmail] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [playlistUrlInput, setPlaylistUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [connectingProvider, setConnectingProvider] = useState<MusicProvider | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [localError, setLocalError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [hiddenPlaylistIds, setHiddenPlaylistIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('quickapps_hidden_playlists_v1') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('quickapps_hidden_playlists_v1', JSON.stringify(hiddenPlaylistIds));
    } catch {}
  }, [hiddenPlaylistIds]);

  const error = localError || playerError;

  const handleConnectProvider = async (provider: MusicProvider, customToken?: string) => {
    const token = customToken?.trim();
    if (!token) {
      setLocalError(
        `Please enter a valid ${provider === 'spotify' ? 'Spotify Client ID:Secret or Token' : 'YouTube Data API v3 Key'}.`
      );
      return;
    }

    setConnectingProvider(provider);
    setLocalError('');
    setStatusMsg(
      provider === 'spotify'
        ? 'Connecting Spotify & fetching playlists...'
        : 'Connecting YouTube Music & fetching playlists...'
    );
    playHapticSound('click');

    try {
      const partition = `persist:music_${provider}_${Date.now()}`;
      const session = await fetchMusicStreamingPlaylists({
        partition,
        provider,
        accessToken: token,
        email: tokenEmail.trim() || `${provider}@user`,
        name: tokenEmail.trim() || (provider === 'spotify' ? 'Spotify' : 'YouTube Music'),
      });

      if (!session) {
        setLocalError(`Failed to connect ${provider} account. Please verify your API Key / Token.`);
        setStatusMsg('');
        return;
      }

      const nextAccounts = [
        session,
        ...accounts.filter((a) => a.id !== session!.id && a.provider !== provider),
      ];
      setAccounts(nextAccounts);

      if (session.playlists && session.playlists.length > 0) {
        const mergedPlaylists = [
          ...session.playlists,
          ...playlists.filter((p) => p.provider !== provider),
        ];
        setPlaylists(mergedPlaylists);
      }

      setScope(provider);
      setSelectedPlaylistId('all');
      setShowTokenDrawer(false);
      setTokenInput('');
      setStatusMsg(
        `Connected ${session.name} (${session.playlists?.length || 0} playlists synced)`
      );
      setTimeout(() => setStatusMsg(''), 3200);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Account sign-in failed.');
      setStatusMsg('');
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleSyncAllAccounts = async () => {
    if (accounts.length === 0 || isSyncing) return;
    setIsSyncing(true);
    setLocalError('');
    setStatusMsg('Syncing Spotify & YouTube playlists...');
    playHapticSound('click');

    try {
      let updatedPlaylists = [...playlists];
      for (const acc of accounts) {
        const synced = await fetchMusicStreamingPlaylists({
          partition: acc.partition,
          provider: acc.provider,
          accessToken: acc.accessToken,
          refreshToken: acc.refreshToken,
          email: acc.email,
          name: acc.name,
        });
        if (synced && synced.playlists) {
          updatedPlaylists = [
            ...synced.playlists,
            ...updatedPlaylists.filter((p) => p.provider !== acc.provider),
          ];
        }
      }
      setPlaylists(updatedPlaylists);
      setStatusMsg('Playlists synced');
      setTimeout(() => setStatusMsg(''), 2200);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to sync playlists.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectAccount = async (accountId: string, provider: MusicProvider) => {
    playHapticSound('click');
    const target = accounts.find((a) => a.id === accountId);
    if (target?.partition) {
      await disconnectMusicStreamingAccount(target.partition);
    }
    setAccounts(accounts.filter((a) => a.id !== accountId));
    setPlaylists(playlists.filter((p) => p.provider !== provider));
    if (scope === provider) {
      setScope('all');
    }
  };

  const addFolder = async () => {
    setLocalError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFolder({ title: 'Choose music folder' });
      const folder = result?.filePaths?.[0];
      if (folder && !folders.includes(folder)) {
        setFolders([...folders, folder]);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not choose music folder.');
    }
  };

  const addAudioFiles = async () => {
    setLocalError('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.selectFile({
        title: 'Choose audio tracks',
        multiple: true,
        filters: [
          {
            name: 'Audio Files',
            extensions: ['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus'],
          },
        ],
      });
      if (!result || result.canceled || !result.filePaths?.length) return;
      const newEntries: PlayableMusicEntry[] = result.filePaths
        .filter((p: string) => AUDIO_EXTENSIONS.test(p))
        .map((p: string) => ({
          name: p.split(/[\\/]/).pop() || p,
          path: p,
          size: 0,
          isDirectory: false,
          provider: 'local',
        }));
      if (newEntries.length > 0) {
        const existing = new Set(customTracks.map((t) => t.path.toLowerCase()));
        setCustomTracks([
          ...customTracks,
          ...newEntries.filter((e) => !existing.has(e.path.toLowerCase())),
        ]);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not choose audio files.');
    }
  };

  const removeFolder = (folder: string) => {
    playHapticSound('click');
    setFolders(folders.filter((item) => item !== folder));
  };

  const visiblePlaylists = useMemo(() => {
    if (scope === 'spotify') return playlists.filter((p) => p.provider === 'spotify');
    if (scope === 'youtube') return playlists.filter((p) => p.provider === 'youtube');
    if (scope === 'local') return [];
    return playlists;
  }, [playlists, scope]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter((file) => {
      const provider = file.provider || 'local';
      if (scope !== 'all' && provider !== scope) return false;
      if (selectedPlaylistId !== 'all' && file.playlistId !== selectedPlaylistId) return false;
      if (selectedPlaylistId === 'all' && file.playlistId && hiddenPlaylistIds.includes(file.playlistId)) return false;
      if (!q) return true;
      return (
        file.name.toLowerCase().includes(q) ||
        (file.artist && file.artist.toLowerCase().includes(q)) ||
        (file.playlistTitle && file.playlistTitle.toLowerCase().includes(q))
      );
    });
  }, [files, scope, selectedPlaylistId, hiddenPlaylistIds, search]);

  const counts = useMemo(() => {
    return {
      all: files.length,
      local: files.filter((f) => (f.provider || 'local') === 'local').length,
      spotify: files.filter((f) => f.provider === 'spotify').length,
      youtube: files.filter((f) => f.provider === 'youtube').length,
    };
  }, [files]);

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
        const dropped: PlayableMusicEntry[] = [];
        for (let i = 0; i < e.dataTransfer.files.length; i++) {
          const f = e.dataTransfer.files[i];
          const p = getFilePathFromDrop(f);
          if (p && AUDIO_EXTENSIONS.test(p)) {
            dropped.push({
              name: p.split(/[\\/]/).pop() || p,
              path: p,
              size: f.size || 0,
              isDirectory: false,
              provider: 'local',
            });
          }
        }
        if (dropped.length > 0) {
          playHapticSound('drop');
          const existing = new Set(customTracks.map((t) => t.path.toLowerCase()));
          setCustomTracks([
            ...customTracks,
            ...dropped.filter((d) => !existing.has(d.path.toLowerCase())),
          ]);
        }
      }}
      className="flex h-full min-h-0 flex-col overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none"
    >
      {/* Single-Line Icon Navbar (like Mail / Drive) */}
      <header className="flex items-center justify-between gap-1.5 border-b border-black/[0.06] dark:border-white/[0.08] px-3 py-2 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            title="Back"
            className="ed-icon-btn"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          </button>
          <Disc3
            className={`w-3.5 h-3.5 text-emerald-400 shrink-0 ${playing ? 'animate-spin' : ''}`}
          />
          <span className="font-bold text-xs truncate text-white">Music Studio</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Connect Spotify button (API Key / Playlist URL method) */}
          <button
            type="button"
            onClick={() => {
              setTokenProvider('spotify');
              setShowTokenDrawer(true);
              playHapticSound('click');
            }}
            title="Add Spotify API Key or Import Playlist"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#1ED760]/15 hover:bg-[#1ED760]/25 border border-[#1ED760]/30 text-[10px] font-semibold text-emerald-300 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="spotify" className="w-3 h-3" />
            <span>+</span>
          </button>

          {/* Connect YouTube Music button (API Key / Playlist URL method) */}
          <button
            type="button"
            onClick={() => {
              setTokenProvider('youtube');
              setShowTokenDrawer(true);
              playHapticSound('click');
            }}
            title="Add YouTube Music API Key or Import Playlist"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[10px] font-semibold text-rose-300 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="youtube" className="w-3 h-3" />
            <span>+</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTokenDrawer((v) => !v)}
            title="Custom OAuth Token"
            className={`ed-icon-btn ${showTokenDrawer ? '!bg-white/15 !text-white' : ''}`}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>

          {accounts.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSyncAllAccounts()}
              title="Sync Spotify & YouTube playlists"
              className="ed-icon-btn"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={() => void addAudioFiles()}
            className="ed-icon-btn"
            title="Add local audio files"
          >
            <FileAudio className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void addFolder()}
            className="ed-icon-btn !text-emerald-400"
            title="Add local music folder"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowFolders((visible) => !visible)}
            className={`ed-icon-btn ${showFolders ? '!bg-white/15 !text-white' : ''}`}
            title="Manage local folders"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Connected Spotify / YouTube Account Chips (Gmail/Drive style) */}
      {accounts.length > 0 && (
        <div className="px-2.5 pt-2 pb-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              onClick={() => {
                setScope(acc.provider);
                setSelectedPlaylistId('all');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-medium border cursor-pointer transition-all shrink-0 ${
                scope === acc.provider
                  ? 'bg-[#262626] text-white border-white/20'
                  : 'bg-[#141414] text-zinc-300 border-white/[0.07] hover:bg-[#1c1c1c]'
              }`}
            >
              <ProviderLogo provider={acc.provider} className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[110px]">{acc.name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDisconnectAccount(acc.id, acc.provider);
                }}
                title="Disconnect account"
                className="text-zinc-500 hover:text-rose-400 ml-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Optional OAuth Token & Playlist URL Import Drawer */}
      {showTokenDrawer && (
        <div className="mx-2.5 mt-2 p-2.5 ed-card space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              Import Playlist URL or OAuth Token
            </span>
            <button
              type="button"
              onClick={() => setShowTokenDrawer(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Direct Spotify / YouTube Playlist URL Import */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={playlistUrlInput}
              onChange={(e) => setPlaylistUrlInput(e.target.value)}
              placeholder="Paste Spotify or YouTube playlist URL..."
              className="ed-search-input !py-1.5 !text-[11px] flex-1"
            />
            <button
              type="button"
              disabled={importingUrl || !playlistUrlInput.trim()}
              onClick={async () => {
                const url = playlistUrlInput.trim();
                if (!url) return;
                setImportingUrl(true);
                setLocalError('');
                try {
                  const playlist = await importMusicPlaylistUrl(url);
                  if (playlist) {
                    setPlaylists([playlist, ...playlists.filter((p) => p.id !== playlist.id)]);
                    if (playlist.provider === 'spotify' || playlist.provider === 'youtube') {
                      setScope(playlist.provider);
                    }
                    setSelectedPlaylistId(playlist.id);
                    setPlaylistUrlInput('');
                    setShowTokenDrawer(false);
                    setStatusMsg(`Imported "${playlist.name}" (${playlist.trackCount} tracks)`);
                    setTimeout(() => setStatusMsg(''), 3000);
                  } else {
                    setLocalError('Could not import playlist URL. Please check the link.');
                  }
                } finally {
                  setImportingUrl(false);
                }
              }}
              className="px-2.5 py-1.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 font-bold text-[10px] shrink-0 disabled:opacity-40 cursor-pointer"
            >
              {importingUrl ? 'Importing...' : 'Import URL'}
            </button>
          </div>

          <div className="border-t border-white/[0.06] pt-2 flex items-center gap-1">
            {(['spotify', 'youtube'] as const).map((prov) => (
              <button
                key={prov}
                type="button"
                onClick={() => setTokenProvider(prov)}
                className={`flex-1 py-1 px-2 rounded-full text-[10px] font-semibold flex items-center justify-center gap-1.5 ${
                  tokenProvider === prov
                    ? 'bg-[#262626] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <ProviderLogo provider={prov} className="w-3 h-3" />
                <span className="capitalize">{prov === 'youtube' ? 'YouTube Music' : 'Spotify'}</span>
              </button>
            ))}
          </div>
          <input
            type="text"
            value={tokenEmail}
            onChange={(e) => setTokenEmail(e.target.value)}
            placeholder={
              tokenProvider === 'youtube'
                ? 'YouTube @handle or Channel ID (e.g. @yourhandle or UC...)'
                : 'Library Name (e.g. My Music)'
            }
            className="ed-search-input !py-1.5 !text-[11px]"
          />
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder={
              tokenProvider === 'spotify'
                ? 'Spotify ClientID:ClientSecret (or OAuth token)'
                : 'YouTube Data API v3 Key (AIzaSy...)'
            }
            className="ed-search-input !py-1.5 !text-[11px] font-mono"
          />
          <button
            type="button"
            onClick={() => void handleConnectProvider(tokenProvider, tokenInput)}
            className="w-full py-1.5 rounded-full bg-white text-black font-bold text-[11px] hover:bg-zinc-200 transition-all cursor-pointer"
          >
            Connect API Key / Token & Fetch Playlists
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-y-auto custom-scrollbar p-2.5 space-y-2">
        {/* Source Scope Segmented Pills */}
        <div className="ed-seg-track w-full flex">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'local', label: `Local (${counts.local})` },
              { id: 'spotify', label: `Spotify (${counts.spotify})` },
              { id: 'youtube', label: `YouTube (${counts.youtube})` },
            ] as { id: ScopeFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setScope(tab.id);
                setSelectedPlaylistId('all');
              }}
              className={`ed-seg-item flex-1 ${scope === tab.id ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Playlist Browser Row (when Spotify or YouTube playlists exist) */}
        {visiblePlaylists.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedPlaylistId('all')}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 flex items-center gap-1 transition-all ${
                  selectedPlaylistId === 'all'
                    ? 'bg-[#262626] text-white'
                    : 'bg-[#141414] text-zinc-400 hover:text-white'
                }`}
              >
                <ListMusic className="w-3 h-3" />
                <span>All Playlists</span>
              </button>
              {visiblePlaylists
                .filter((pl) => !hiddenPlaylistIds.includes(pl.id))
                .map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 flex items-center gap-1.5 transition-all ${
                      selectedPlaylistId === pl.id
                        ? 'bg-[#262626] text-white border border-white/15'
                        : 'bg-[#141414] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <ProviderLogo provider={pl.provider} className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[120px]">{pl.name}</span>
                    <span className="text-[9px] font-mono opacity-60">{pl.trackCount}</span>
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setShowPlaylistPicker((v) => !v)}
                className={`px-2 py-1 rounded-full text-[10px] font-semibold shrink-0 cursor-pointer transition-all ${
                  showPlaylistPicker
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                    : 'bg-[#141414] text-zinc-400 hover:text-white'
                }`}
                title="Choose which playlists to show (hide courses, etc.)"
              >
                Filter ({visiblePlaylists.length - hiddenPlaylistIds.filter((id) => visiblePlaylists.some((p) => p.id === id)).length}/{visiblePlaylists.length})
              </button>
            </div>

            {showPlaylistPicker && (
              <div className="ed-card p-2 flex flex-wrap gap-1.5">
                {visiblePlaylists.map((pl) => {
                  const isIncluded = !hiddenPlaylistIds.includes(pl.id);
                  return (
                    <button
                      key={`pick-${pl.id}`}
                      type="button"
                      onClick={() => {
                        setHiddenPlaylistIds((prev) =>
                          isIncluded ? [...prev, pl.id] : prev.filter((id) => id !== pl.id)
                        );
                        if (isIncluded && selectedPlaylistId === pl.id) {
                          setSelectedPlaylistId('all');
                        }
                      }}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-all ${
                        isIncluded
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                          : 'bg-white/[0.04] text-zinc-500 border border-white/[0.06] line-through'
                      }`}
                    >
                      <span>{isIncluded ? '✓' : '+'}</span>
                      <span className="truncate max-w-[140px]">{pl.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Status Banner */}
        {statusMsg && (
          <div className="px-2.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium flex items-center gap-1.5">
            <Loader2 className={`w-3 h-3 ${connectingProvider || isSyncing ? 'animate-spin' : ''}`} />
            <span className="truncate">{statusMsg}</span>
          </div>
        )}

        {/* Watched Local Folders Drawer */}
        {showFolders && (
          <section className="ed-card p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-zinc-200">
                Watched Local Music Folders
              </span>
              <button
                type="button"
                onClick={() => setShowFolders(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
                title="Close folder list"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {folders.length === 0 ? (
              <p className="text-[10px] text-zinc-400">No folders watched.</p>
            ) : (
              folders.map((folder) => (
                <div
                  key={folder}
                  className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5 text-[10px]"
                >
                  <span className="truncate text-zinc-300">
                    {folder === '__DEFAULT_MUSIC__' ? 'Windows Music Folder (Default)' : folder}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFolder(folder)}
                    className="text-zinc-400 hover:text-rose-400 cursor-pointer"
                    title="Remove folder"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </section>
        )}

        {/* Search Input */}
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search songs, artists, or playlists..."
            className="ed-search-input !pl-8 !pr-7 !py-1.5 !text-[11px]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              title="Clear search"
              className="absolute right-2.5 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Track List */}
        <section className="space-y-1">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-2 text-[10px] text-rose-400"
            >
              {error}
            </div>
          )}
          {loading ? (
            <div className="flex flex-col items-center py-8 text-zinc-500">
              <div className="mb-2 h-5 w-5 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              <span className="text-[10px]">Loading library & playlists...</span>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="ed-card p-5 text-center space-y-2">
              <Music2 className="w-7 h-7 mx-auto text-emerald-400/70" />
              <p className="font-semibold text-zinc-200 text-xs">
                {search ? 'No matching tracks' : 'No tracks in this view'}
              </p>
              <p className="text-[10px] text-zinc-400 leading-relaxed">
                Click the Spotify or YouTube Music icons in the top bar to sign in and fetch your playlists, or add a local audio folder.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredFiles.slice(0, 300).map((file, idx) => {
                const active = currentTrack?.path === file.path;
                const provider = file.provider || 'local';
                return (
                  <div
                    key={file.path}
                    onClick={() => {
                      playHapticSound('click');
                      void playTrackByPath(file.path);
                    }}
                    className={`ed-card flex w-full items-center gap-2.5 p-2 text-left transition cursor-pointer group ${
                      active ? '!border-emerald-500/40 !bg-emerald-500/10' : ''
                    }`}
                  >
                    <div
                      className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl overflow-hidden bg-gradient-to-br ${
                        gradients[idx % gradients.length]
                      }`}
                    >
                      {file.coverUrl ? (
                        <img
                          src={file.coverUrl}
                          alt={file.name}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                          className="w-full h-full object-cover relative z-10"
                        />
                      ) : null}
                      {active && playing ? (
                        <span className="flex h-3.5 items-end gap-0.5">
                          <i className="h-1.5 w-0.5 animate-pulse bg-emerald-300" />
                          <i className="h-3.5 w-0.5 animate-pulse bg-emerald-300 [animation-delay:150ms]" />
                          <i className="h-2.5 w-0.5 animate-pulse bg-emerald-300 [animation-delay:300ms]" />
                        </span>
                      ) : (
                        <Music2 className="w-3.5 h-3.5 text-white/90" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {provider !== 'local' && (
                          <ProviderLogo provider={provider} className="w-3 h-3 shrink-0" />
                        )}
                        <p
                          className={`truncate text-[11px] font-semibold ${
                            active ? 'text-emerald-400' : 'text-zinc-100'
                          }`}
                        >
                          {file.name.replace(/\.[^.]+$/, '')}
                        </p>
                      </div>
                      <p className="truncate text-[9px] text-zinc-400">
                        {file.artist
                          ? `${file.artist}${file.playlistTitle ? ` • ${file.playlistTitle}` : ''}`
                          : file.path.split(/[\\/]/).slice(-2).join(' / ')}
                      </p>
                    </div>

                    {file.externalUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void openExternalLink(file.externalUrl!);
                        }}
                        title="Open in Spotify / YouTube"
                        className="p-1 rounded-full text-zinc-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}

                    <span className="text-zinc-400 opacity-0 group-hover:opacity-100 pr-0.5">
                      <Play className="w-3.5 h-3.5" />
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Persistent Now Playing Card & Controls Footer */}
      <section className="shrink-0 border-t border-white/[0.08] bg-[#0b0c0f] px-3 py-2.5 space-y-2">
        {currentTrack && (
          <div className="flex items-center gap-2.5">
            <div className="relative w-10 h-10 rounded-xl overflow-hidden bg-gradient-to-br from-emerald-700/70 to-teal-950 border border-white/10 shrink-0 flex items-center justify-center">
              {currentTrack.coverUrl ? (
                <img
                  src={currentTrack.coverUrl}
                  alt={currentTrack.name}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  className="w-full h-full object-cover relative z-10"
                />
              ) : null}
              <Disc3 className={`w-4 h-4 text-emerald-300/80 absolute ${playing ? 'animate-spin' : ''}`} />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {currentTrack.provider && currentTrack.provider !== 'local' && (
                  <ProviderLogo provider={currentTrack.provider} className="w-3 h-3 shrink-0" />
                )}
                <span className="text-[11px] font-semibold text-white truncate">
                  {currentTrack.name.replace(/\.[^.]+$/, '')}
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 truncate">
                {currentTrack.artist || 'Local Audio'}
              </div>
            </div>

            {resolvingStream && (
              <span className="text-[9px] font-mono text-emerald-400 shrink-0 flex items-center gap-1">
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                Buffering
              </span>
            )}
          </div>
        )}

        <div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value)) {
                seek(value);
              }
            }}
            className="h-1 w-full cursor-pointer accent-emerald-500"
            aria-label="Seek track"
          />
          <div className="flex justify-between text-[9px] font-mono text-zinc-500">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShuffle(!shuffle)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                shuffle
                  ? 'text-emerald-400 bg-emerald-500/15'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Toggle shuffle"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setRepeatOne(!repeatOne)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                repeatOne
                  ? 'text-emerald-400 bg-emerald-500/15'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Repeat current track"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                playPrevious();
              }}
              disabled={!files.length}
              className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
              title="Previous"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                void togglePlayback();
              }}
              disabled={!files.length}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black shadow hover:bg-zinc-200 disabled:opacity-40 transition cursor-pointer"
              title={playing ? 'Pause' : 'Play'}
            >
              {resolvingStream ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : playing ? (
                <Pause className="w-3.5 h-3.5" fill="currentColor" />
              ) : (
                <Play className="w-3.5 h-3.5" fill="currentColor" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                playNext();
              }}
              disabled={!files.length}
              className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
              title="Next"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 w-20">
            <button
              type="button"
              onClick={() => setVolume(volume === 0 ? 0.8 : 0)}
              className="text-zinc-400 hover:text-white cursor-pointer"
              title={volume === 0 ? 'Unmute' : 'Mute'}
            >
              {volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              className="h-1 w-full cursor-pointer accent-emerald-500"
              title="Volume"
              aria-label="Volume"
            />
          </div>
        </div>
      </section>
    </div>
  );
};

export default QuickMusicExtension;
