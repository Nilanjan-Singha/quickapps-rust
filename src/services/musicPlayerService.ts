import { useEffect, useState } from 'react';
import {
  UtilityFileEntry,
  MusicAccountSession,
  MusicPlaylistItem,
  MusicTrackItem,
} from '../types';

const AUDIO_EXTENSIONS = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;
const STORAGE_FOLDERS_KEY = 'quickapps_music_folders_v1';
const STORAGE_TRACKS_KEY = 'quickapps_music_custom_tracks_v1';
const STORAGE_ACCOUNTS_KEY = 'quickapps_music_accounts_v1';
const STORAGE_PLAYLISTS_KEY = 'quickapps_music_playlists_v1';
const CHANNEL_NAME = 'quickapps_music_channel_v1';

export interface PlayableMusicEntry extends UtilityFileEntry {
  provider?: 'local' | 'spotify' | 'youtube';
  artist?: string;
  album?: string;
  coverUrl?: string;
  streamUrl?: string;
  externalUrl?: string;
  videoId?: string;
  playlistId?: string;
  playlistTitle?: string;
}

export interface MusicPlayerState {
  folders: string[];
  customTracks: PlayableMusicEntry[];
  accounts: MusicAccountSession[];
  playlists: MusicPlaylistItem[];
  files: PlayableMusicEntry[];
  currentIndex: number;
  playing: boolean;
  loading: boolean;
  resolvingStream: boolean;
  duration: number;
  currentTime: number;
  volume: number;
  shuffle: boolean;
  repeatOne: boolean;
  error: string;
}

type MusicCommand =
  | { type: 'REQUEST_STATE' }
  | { type: 'PLAY_TRACK'; index: number }
  | { type: 'PLAY_BY_PATH'; path: string }
  | { type: 'TOGGLE_PLAYBACK' }
  | { type: 'PLAY_NEXT' }
  | { type: 'PLAY_PREVIOUS' }
  | { type: 'SEEK'; time: number }
  | { type: 'SET_VOLUME'; volume: number }
  | { type: 'SET_SHUFFLE'; shuffle: boolean }
  | { type: 'SET_REPEAT_ONE'; repeatOne: boolean }
  | { type: 'SET_FOLDERS'; folders: string[] }
  | { type: 'SET_CUSTOM_TRACKS'; customTracks: PlayableMusicEntry[] }
  | { type: 'SET_ACCOUNTS'; accounts: MusicAccountSession[] }
  | { type: 'SET_PLAYLISTS'; playlists: MusicPlaylistItem[] };

type BroadcastPayload =
  | { kind: 'STATE'; state: MusicPlayerState }
  | { kind: 'COMMAND'; command: MusicCommand };

const isSlaveWindowInstance =
  typeof window !== 'undefined' &&
  Boolean(window.electronAPI?.isElectron) &&
  (new URLSearchParams(window.location.search).get('presentation') === 'center' ||
    new URLSearchParams(window.location.search).get('windowMode') === 'topnotch');

function loadSavedFolders(): string[] {
  try {
    const saved = localStorage.getItem(STORAGE_FOLDERS_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === 'string');
      }
    }
  } catch {
    // ignore
  }
  return ['__DEFAULT_MUSIC__'];
}

function loadSavedCustomTracks(): PlayableMusicEntry[] {
  try {
    const saved = localStorage.getItem(STORAGE_TRACKS_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed as PlayableMusicEntry[];
    }
  } catch {
    // ignore
  }
  return [];
}

function loadSavedAccounts(): MusicAccountSession[] {
  try {
    const saved = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed as MusicAccountSession[];
    }
  } catch {
    // ignore
  }
  return [];
}

function loadSavedPlaylists(): MusicPlaylistItem[] {
  try {
    const saved = localStorage.getItem(STORAGE_PLAYLISTS_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed as MusicPlaylistItem[];
    }
  } catch {
    // ignore
  }
  return [];
}

function convertStreamTrackToEntry(
  track: MusicTrackItem,
  playlist?: MusicPlaylistItem
): PlayableMusicEntry {
  return {
    name: track.title,
    path: `stream://${track.provider}/${track.id}`,
    size: 0,
    isDirectory: false,
    provider: track.provider,
    artist: track.artist,
    album: track.album || playlist?.name,
    coverUrl: track.thumbnailUrl || (track as any).imageUrl || playlist?.thumbnailUrl,
    streamUrl: track.streamUrl,
    externalUrl: track.externalUrl,
    videoId: track.videoId,
    playlistId: playlist?.id,
    playlistTitle: playlist?.name,
  };
}

class MusicPlayerController {
  private state: MusicPlayerState = {
    folders: loadSavedFolders(),
    customTracks: loadSavedCustomTracks(),
    accounts: loadSavedAccounts(),
    playlists: loadSavedPlaylists(),
    files: [],
    currentIndex: -1,
    playing: false,
    loading: true,
    resolvingStream: false,
    duration: 0,
    currentTime: 0,
    volume: 0.8,
    shuffle: false,
    repeatOne: false,
    error: '',
  };

  private listeners = new Set<(state: MusicPlayerState) => void>();
  private audio: HTMLAudioElement | null = null;
  private channel: BroadcastChannel | null = null;
  private initialized = false;

  constructor() {
    if (typeof window === 'undefined') return;

    try {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (event: MessageEvent<BroadcastPayload>) => {
        const data = event.data;
        if (!data) return;
        if (isSlaveWindowInstance && data.kind === 'STATE') {
          this.state = data.state;
          this.notifyLocal();
        } else if (!isSlaveWindowInstance && data.kind === 'COMMAND') {
          void this.handleCommand(data.command);
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }

    if (!isSlaveWindowInstance) {
      this.initPrimaryAudio();
    } else {
      this.sendCommand({ type: 'REQUEST_STATE' });
      void this.refreshLibrary();
    }
  }

  private initPrimaryAudio() {
    if (this.initialized) return;
    this.initialized = true;
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.state.volume;
    this.audio = audio;

    audio.addEventListener('timeupdate', () => {
      this.updateState({ currentTime: audio.currentTime || 0 });
    });
    audio.addEventListener('loadedmetadata', () => {
      this.updateState({ duration: audio.duration || 0 });
    });
    audio.addEventListener('play', () => {
      this.updateState({ playing: true, resolvingStream: false });
    });
    audio.addEventListener('pause', () => {
      this.updateState({ playing: false });
    });
    audio.addEventListener('ended', () => {
      this.playNext();
    });
    audio.addEventListener('error', () => {
      this.updateState({
        playing: false,
        resolvingStream: false,
        error: 'Could not play this audio track.',
      });
    });

    void this.refreshLibrary();
  }

  private notifyLocal() {
    const snapshot = { ...this.state };
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private broadcastState() {
    if (isSlaveWindowInstance || !this.channel) return;
    try {
      this.channel.postMessage({
        kind: 'STATE',
        state: this.state,
      } satisfies BroadcastPayload);
    } catch {
      // ignore
    }
  }

  private updateState(partial: Partial<MusicPlayerState>) {
    this.state = { ...this.state, ...partial };
    this.notifyLocal();
    this.broadcastState();
  }

  private sendCommand(command: MusicCommand) {
    if (!this.channel) return;
    try {
      this.channel.postMessage({
        kind: 'COMMAND',
        command,
      } satisfies BroadcastPayload);
    } catch {
      // ignore
    }
  }

  private async handleCommand(command: MusicCommand) {
    switch (command.type) {
      case 'REQUEST_STATE':
        this.broadcastState();
        break;
      case 'PLAY_TRACK':
        await this.playTrack(command.index);
        break;
      case 'PLAY_BY_PATH':
        await this.playTrackByPath(command.path);
        break;
      case 'TOGGLE_PLAYBACK':
        await this.togglePlayback();
        break;
      case 'PLAY_NEXT':
        this.playNext();
        break;
      case 'PLAY_PREVIOUS':
        this.playPrevious();
        break;
      case 'SEEK':
        this.seek(command.time);
        break;
      case 'SET_VOLUME':
        this.setVolume(command.volume);
        break;
      case 'SET_SHUFFLE':
        this.setShuffle(command.shuffle);
        break;
      case 'SET_REPEAT_ONE':
        this.setRepeatOne(command.repeatOne);
        break;
      case 'SET_FOLDERS':
        this.setFolders(command.folders);
        break;
      case 'SET_CUSTOM_TRACKS':
        this.setCustomTracks(command.customTracks);
        break;
      case 'SET_ACCOUNTS':
        this.setAccounts(command.accounts);
        break;
      case 'SET_PLAYLISTS':
        this.setPlaylists(command.playlists);
        break;
    }
  }

  getState(): MusicPlayerState {
    return this.state;
  }

  subscribe(listener: (state: MusicPlayerState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'REQUEST_STATE' });
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private buildMergedTrackList(localScanned: PlayableMusicEntry[]): PlayableMusicEntry[] {
    const streamEntries: PlayableMusicEntry[] = [];
    for (const pl of this.state.playlists) {
      for (const tr of pl.tracks || []) {
        streamEntries.push(convertStreamTrackToEntry(tr, pl));
      }
    }

    const seenPaths = new Set<string>();
    const merged: PlayableMusicEntry[] = [];
    for (const item of [...this.state.customTracks, ...localScanned, ...streamEntries]) {
      const key = item.path.toLowerCase();
      if (!seenPaths.has(key)) {
        seenPaths.add(key);
        merged.push({
          ...item,
          provider: item.provider || 'local',
        });
      }
    }
    return merged;
  }

  async refreshLibrary() {
    this.updateState({ loading: true, error: '' });
    try {
      const serverPromise =
        this.serverUrl || !window.electronAPI?.utilityStartServer
          ? Promise.resolve(this.serverUrl)
          : window.electronAPI
              .utilityStartServer('__DEFAULT_MUSIC__')
              .then((res) => (res?.success && res.url ? res.url : null))
              .catch(() => null);

      const [resolvedBaseUrl, groups] = await Promise.all([
        serverPromise,
        Promise.all(
          this.state.folders.map(async (folder) => {
            const result = await window.electronAPI?.utilityListFiles(folder);
            return Array.isArray(result) ? result : [];
          })
        ),
      ]);
      if (resolvedBaseUrl && !this.serverUrl) {
        this.serverUrl = resolvedBaseUrl;
      }

      const scannedTracks: PlayableMusicEntry[] = groups
        .flat()
        .filter((file) => !file.isDirectory && AUDIO_EXTENSIONS.test(file.path))
        .map((file) => ({
          ...file,
          provider: 'local' as const,
          coverUrl: this.serverUrl
            ? `${this.serverUrl}/__cover?file=${encodeURIComponent(file.path)}`
            : undefined,
        }));

      const merged = this.buildMergedTrackList(scannedTracks);

      const currentTrackPath = this.state.files[this.state.currentIndex]?.path;
      let nextIndex = this.state.currentIndex;
      if (currentTrackPath) {
        nextIndex = merged.findIndex(
          (f) => f.path.toLowerCase() === currentTrackPath.toLowerCase()
        );
      } else if (nextIndex >= merged.length) {
        nextIndex = -1;
      }

      this.updateState({
        files: merged,
        currentIndex: nextIndex,
        loading: false,
      });
    } catch (err) {
      const fallbackMerged = this.buildMergedTrackList([]);
      this.updateState({
        files: fallbackMerged,
        loading: false,
        error: err instanceof Error ? err.message : 'Could not load music folders.',
      });
    }
  }

  setFolders(folders: string[]) {
    try {
      localStorage.setItem(STORAGE_FOLDERS_KEY, JSON.stringify(folders));
    } catch {
      // ignore
    }
    if (isSlaveWindowInstance) {
      this.updateState({ folders });
      this.sendCommand({ type: 'SET_FOLDERS', folders });
      return;
    }
    this.updateState({ folders });
    void this.refreshLibrary();
  }

  setCustomTracks(customTracks: PlayableMusicEntry[]) {
    try {
      localStorage.setItem(STORAGE_TRACKS_KEY, JSON.stringify(customTracks));
    } catch {
      // ignore
    }
    if (isSlaveWindowInstance) {
      this.updateState({ customTracks });
      this.sendCommand({ type: 'SET_CUSTOM_TRACKS', customTracks });
      return;
    }
    this.updateState({ customTracks });
    void this.refreshLibrary();
  }

  setAccounts(accounts: MusicAccountSession[]) {
    try {
      localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch {
      // ignore
    }
    if (isSlaveWindowInstance) {
      this.updateState({ accounts });
      this.sendCommand({ type: 'SET_ACCOUNTS', accounts });
      return;
    }
    this.updateState({ accounts });
  }

  setPlaylists(playlists: MusicPlaylistItem[]) {
    try {
      localStorage.setItem(STORAGE_PLAYLISTS_KEY, JSON.stringify(playlists));
    } catch {
      // ignore
    }
    if (isSlaveWindowInstance) {
      this.updateState({ playlists });
      this.sendCommand({ type: 'SET_PLAYLISTS', playlists });
      return;
    }
    this.updateState({ playlists });
    void this.refreshLibrary();
  }

  async playTrackByPath(path: string) {
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'PLAY_BY_PATH', path });
      return;
    }
    const idx = this.state.files.findIndex((f) => f.path === path);
    if (idx >= 0) {
      await this.playTrack(idx);
    }
  }

  async playTrack(index: number) {
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'PLAY_TRACK', index });
      return;
    }
    const track = this.state.files[index];
    if (!track || !this.audio) return;
    this.updateState({ error: '', currentIndex: index, currentTime: 0 });

    try {
      // Streaming track (Spotify / YouTube Music)
      if (track.provider === 'spotify' || track.provider === 'youtube' || track.path.startsWith('stream://')) {
        this.updateState({ resolvingStream: true });
        let directUrl = track.streamUrl || '';
        if (!directUrl && window.electronAPI?.musicResolveStream) {
          const resolved = await window.electronAPI.musicResolveStream({
            title: track.name,
            artist: track.artist || '',
            videoId: track.videoId,
            externalUrl: track.externalUrl,
            provider: track.provider,
          });
          if (resolved?.success && resolved.streamUrl) {
            directUrl = resolved.streamUrl;
            track.streamUrl = directUrl;
          } else {
            throw new Error(resolved?.error || 'Could not resolve audio stream.');
          }
        }
        if (!directUrl) {
          throw new Error('Could not resolve direct audio stream for this track.');
        }
        this.audio.src = directUrl;
        this.audio.load();
        await this.audio.play();
        this.updateState({ resolvingStream: false });
        return;
      }

      // Local audio file
      const folderHint = this.state.folders[0] || '__DEFAULT_MUSIC__';
      const server: any = await window.electronAPI?.utilityStartServer(folderHint);
      if (!server?.success || !(server.localUrl || server.url)) {
        throw new Error(server?.error || 'Could not start the local music stream.');
      }
      const baseUrl = server.localUrl || server.url;
      this.audio.src = `${baseUrl}/__stream?file=${encodeURIComponent(track.path)}`;
      this.audio.load();
      await this.audio.play();
    } catch (err) {
      this.updateState({
        playing: false,
        resolvingStream: false,
        error: err instanceof Error ? err.message : 'Playback failed.',
      });
    }
  }

  async togglePlayback() {
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'TOGGLE_PLAYBACK' });
      return;
    }
    if (!this.audio) return;
    this.updateState({ error: '' });
    if (this.audio.paused) {
      if (!this.audio.src && this.state.files.length > 0) {
        await this.playTrack(this.state.currentIndex >= 0 ? this.state.currentIndex : 0);
      } else {
        try {
          await this.audio.play();
        } catch (err) {
          this.updateState({
            error: err instanceof Error ? err.message : 'Could not start playback.',
          });
        }
      }
    } else {
      this.audio.pause();
    }
  }

  playNext() {
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'PLAY_NEXT' });
      return;
    }
    const { files, repeatOne, currentIndex, shuffle } = this.state;
    if (!files.length) return;
    if (repeatOne && currentIndex >= 0 && this.audio) {
      this.audio.currentTime = 0;
      void this.audio.play();
      return;
    }
    if (shuffle && files.length > 1) {
      let nextIdx = Math.floor(Math.random() * files.length);
      if (nextIdx === currentIndex) nextIdx = (nextIdx + 1) % files.length;
      void this.playTrack(nextIdx);
      return;
    }
    void this.playTrack(currentIndex < 0 ? 0 : (currentIndex + 1) % files.length);
  }

  playPrevious() {
    if (isSlaveWindowInstance) {
      this.sendCommand({ type: 'PLAY_PREVIOUS' });
      return;
    }
    const { files, currentTime, currentIndex } = this.state;
    if (!files.length) return;
    if (currentTime > 3 && this.audio) {
      this.audio.currentTime = 0;
      return;
    }
    void this.playTrack(currentIndex <= 0 ? files.length - 1 : currentIndex - 1);
  }

  seek(time: number) {
    if (isSlaveWindowInstance) {
      this.updateState({ currentTime: time });
      this.sendCommand({ type: 'SEEK', time });
      return;
    }
    if (this.audio && Number.isFinite(time)) {
      this.audio.currentTime = time;
      this.updateState({ currentTime: time });
    }
  }

  setVolume(volume: number) {
    const clamped = Math.max(0, Math.min(1, volume));
    if (isSlaveWindowInstance) {
      this.updateState({ volume: clamped });
      this.sendCommand({ type: 'SET_VOLUME', volume: clamped });
      return;
    }
    if (this.audio) {
      this.audio.volume = clamped;
    }
    this.updateState({ volume: clamped });
  }

  setShuffle(shuffle: boolean) {
    if (isSlaveWindowInstance) {
      this.updateState({ shuffle });
      this.sendCommand({ type: 'SET_SHUFFLE', shuffle });
      return;
    }
    this.updateState({ shuffle });
  }

  setRepeatOne(repeatOne: boolean) {
    if (isSlaveWindowInstance) {
      this.updateState({ repeatOne });
      this.sendCommand({ type: 'SET_REPEAT_ONE', repeatOne });
      return;
    }
    this.updateState({ repeatOne });
  }
}

export const musicPlayer = new MusicPlayerController();

export function useMusicPlayer() {
  const [state, setState] = useState<MusicPlayerState>(() => musicPlayer.getState());

  useEffect(() => {
    return musicPlayer.subscribe(setState);
  }, []);

  return {
    ...state,
    currentTrack: state.files[state.currentIndex] || null,
    playTrack: (index: number) => musicPlayer.playTrack(index),
    playTrackByPath: (path: string) => musicPlayer.playTrackByPath(path),
    togglePlayback: () => musicPlayer.togglePlayback(),
    playNext: () => musicPlayer.playNext(),
    playPrevious: () => musicPlayer.playPrevious(),
    seek: (time: number) => musicPlayer.seek(time),
    setVolume: (vol: number) => musicPlayer.setVolume(vol),
    setShuffle: (shuffle: boolean) => musicPlayer.setShuffle(shuffle),
    setRepeatOne: (repeatOne: boolean) => musicPlayer.setRepeatOne(repeatOne),
    setFolders: (folders: string[]) => musicPlayer.setFolders(folders),
    setCustomTracks: (tracks: PlayableMusicEntry[]) => musicPlayer.setCustomTracks(tracks),
    setAccounts: (accounts: MusicAccountSession[]) => musicPlayer.setAccounts(accounts),
    setPlaylists: (playlists: MusicPlaylistItem[]) => musicPlayer.setPlaylists(playlists),
    refreshLibrary: () => musicPlayer.refreshLibrary(),
  };
}
