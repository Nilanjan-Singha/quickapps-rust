import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Tv,
  Film,
  Search,
  Plus,
  Check,
  Clock,
  Play,
  Star,
  ExternalLink,
  Trash2,
  Sparkles,
  Layers,
  ChevronRight,
  TrendingUp,
  Settings,
  KeyRound,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { openExternalLink, playHapticSound } from '../services/electronService';

export type WatchlistStatus = 'watching' | 'completed' | 'plan' | 'hold' | 'dropped';

export interface WatchlistItem {
  id: string;
  title: string;
  type: 'anime' | 'movie' | 'tv';
  status: WatchlistStatus;
  score?: number;
  posterUrl: string;
  totalEpisodes?: number;
  currentEpisode?: number;
  year?: number;
  genres?: string[];
  overview?: string;
  sourceUrl?: string;
  updatedAt: number;
}

const WATCHLIST_STORAGE_KEY = 'edgedrop_watchlist_items_v1';
const TMDB_KEY_STORAGE = 'edgedrop_watchlist_tmdb_key_v1';

const STARTER_COLLECTION: WatchlistItem[] = [
  {
    id: 'anilist-16498',
    title: 'Attack on Titan',
    type: 'anime',
    status: 'completed',
    score: 9.0,
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-73IhOXpJZiDY.png',
    totalEpisodes: 25,
    currentEpisode: 25,
    year: 2013,
    genres: ['Action', 'Drama', 'Fantasy', 'Mystery'],
    overview: 'Centuries ago, mankind was slaughtered by monstrous titan humanoids. Eren Jaeger vows to cleanse the earth of them.',
    sourceUrl: 'https://anilist.co/anime/16498',
    updatedAt: Date.now() - 86400000,
  },
  {
    id: 'anilist-11757',
    title: 'Sword Art Online',
    type: 'anime',
    status: 'watching',
    score: 7.6,
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11757-55Xg6YdJvI1c.jpg',
    totalEpisodes: 25,
    currentEpisode: 14,
    year: 2012,
    genres: ['Action', 'Adventure', 'Fantasy', 'Romance'],
    overview: 'Players are trapped inside a VRMMORPG where death in-game results in real world death.',
    sourceUrl: 'https://anilist.co/anime/11757',
    updatedAt: Date.now() - 3600000,
  },
  {
    id: 'tmdb-157336',
    title: 'Interstellar',
    type: 'movie',
    status: 'completed',
    score: 8.7,
    posterUrl: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
    totalEpisodes: 1,
    currentEpisode: 1,
    year: 2014,
    genres: ['Adventure', 'Drama', 'Sci-Fi'],
    overview: 'A team of explorers travel through a wormhole in space in an attempt to ensure humanity\'s survival.',
    sourceUrl: 'https://www.themoviedb.org/movie/157336',
    updatedAt: Date.now() - 7200000,
  },
  {
    id: 'tmdb-66732',
    title: 'Stranger Things',
    type: 'tv',
    status: 'watching',
    score: 8.6,
    posterUrl: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg',
    totalEpisodes: 34,
    currentEpisode: 26,
    year: 2016,
    genres: ['Drama', 'Fantasy', 'Horror', 'Mystery'],
    overview: 'When a young boy vanishes, a small town uncovers a mystery involving secret experiments and terrifying supernatural forces.',
    sourceUrl: 'https://www.themoviedb.org/tv/66732',
    updatedAt: Date.now(),
  },
];

export const WatchlistExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [items, setItems] = useState<WatchlistItem[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      return raw ? JSON.parse(raw) : STARTER_COLLECTION;
    } catch {
      return STARTER_COLLECTION;
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<WatchlistItem[]>([]);
  const [isSearchingApi, setIsSearchingApi] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | WatchlistStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'anime' | 'movie' | 'tv'>('all');
  const [hoveredCard, setHoveredCard] = useState<WatchlistItem | null>(null);

  // TMDB API Key & Settings Panel state
  const [tmdbApiKey, setTmdbApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(TMDB_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showSettings, setShowSettings] = useState(false);
  const [tmdbInput, setTmdbInput] = useState(() => tmdbApiKey);
  const [keySaveMessage, setKeySaveMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(items));
    } catch {}
  }, [items]);

  // Search AniList GraphQL + TMDB Multi-search (with fallback to TVMaze)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || q.length < 2) {
      setSearchResults([]);
      setIsSearchingApi(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingApi(true);
      const results: WatchlistItem[] = [];

      try {
        // 1. Search AniList GraphQL for Anime
        const anilistQuery = `
          query ($search: String) {
            Page(page: 1, perPage: 4) {
              media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
                id
                title { romaji english }
                coverImage { large }
                episodes
                averageScore
                seasonYear
                genres
                description
                siteUrl
              }
            }
          }
        `;
        const aniRes = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: anilistQuery, variables: { search: q } }),
        });

        if (aniRes.ok) {
          const aniJson = await aniRes.json();
          const list = aniJson?.data?.Page?.media || [];
          for (const m of list) {
            results.push({
              id: `anilist-${m.id}`,
              title: m.title.english || m.title.romaji,
              type: 'anime',
              status: 'plan',
              score: m.averageScore ? Math.round((m.averageScore / 10) * 10) / 10 : undefined,
              posterUrl: m.coverImage?.large || '',
              totalEpisodes: m.episodes || undefined,
              currentEpisode: 0,
              year: m.seasonYear || undefined,
              genres: m.genres?.slice(0, 3),
              overview: (m.description || '').replace(/<[^>]*>/g, '').slice(0, 180),
              sourceUrl: m.siteUrl,
              updatedAt: Date.now(),
            });
          }
        }
      } catch (e) {
        // Fallback or ignore network error
      }

      // 2. Search TMDB Multi-search if API key is provided
      const key = tmdbApiKey.trim();
      let tmdbFound = false;

      if (key) {
        try {
          const isBearer = key.startsWith('eyJ') || key.length > 50;
          const endpoint = isBearer
            ? `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(q)}&include_adult=false&language=en-US&page=1`
            : `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&include_adult=false&language=en-US&page=1`;

          const tmdbRes = await fetch(endpoint, {
            headers: isBearer
              ? { Authorization: `Bearer ${key}`, Accept: 'application/json' }
              : { Accept: 'application/json' },
          });

          if (tmdbRes.ok) {
            const tmdbJson = await tmdbRes.json();
            const list = tmdbJson?.results || [];
            for (const item of list) {
              if (item.media_type !== 'movie' && item.media_type !== 'tv') continue;
              const isMovie = item.media_type === 'movie';
              const title = isMovie ? (item.title || item.original_title) : (item.name || item.original_name);
              if (!title) continue;

              const dateStr = isMovie ? item.release_date : item.first_air_date;
              const year = dateStr ? parseInt(dateStr.slice(0, 4)) : undefined;
              const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '';
              const score = typeof item.vote_average === 'number' && item.vote_average > 0
                ? Math.round(item.vote_average * 10) / 10
                : undefined;

              results.push({
                id: `tmdb-${item.media_type}-${item.id}`,
                title,
                type: isMovie ? 'movie' : 'tv',
                status: 'plan',
                score,
                posterUrl: poster,
                year,
                overview: item.overview ? item.overview.slice(0, 200) : undefined,
                sourceUrl: `https://www.themoviedb.org/${item.media_type}/${item.id}`,
                updatedAt: Date.now(),
              });
              tmdbFound = true;
            }
          }
        } catch (tmdbErr) {
          console.warn('TMDB search failed:', tmdbErr);
        }
      }

      // 3. Fallback to TVMaze if no TMDB results or key not configured
      if (!tmdbFound) {
        try {
          const tvRes = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
          if (tvRes.ok) {
            const tvJson = await tvRes.json();
            for (const item of (tvJson || []).slice(0, 3)) {
              const show = item.show;
              results.push({
                id: `tvmaze-${show.id}`,
                title: show.name,
                type: 'tv',
                status: 'plan',
                score: show.rating?.average || undefined,
                posterUrl: show.image?.medium || show.image?.original || '',
                year: show.premiered ? parseInt(show.premiered.slice(0, 4)) : undefined,
                genres: show.genres?.slice(0, 3),
                overview: (show.summary || '').replace(/<[^>]*>/g, '').slice(0, 180),
                sourceUrl: show.url,
                updatedAt: Date.now(),
              });
            }
          }
        } catch (e) {}
      }

      setSearchResults(results);
      setIsSearchingApi(false);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery, tmdbApiKey]);

  const handleSaveTmdbKey = () => {
    const trimmed = tmdbInput.trim();
    setTmdbApiKey(trimmed);
    try {
      if (trimmed) {
        localStorage.setItem(TMDB_KEY_STORAGE, trimmed);
        setKeySaveMessage('TMDB Key saved successfully!');
      } else {
        localStorage.removeItem(TMDB_KEY_STORAGE);
        setKeySaveMessage('TMDB Key cleared.');
      }
    } catch {}
    playHapticSound('launch');
    setTimeout(() => setKeySaveMessage(null), 2500);
  };

  const handleToggleStatus = (id: string, newStatus: WatchlistStatus) => {
    playHapticSound('click');
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status: newStatus, updatedAt: Date.now() } : item
      )
    );
  };

  const handleUpdateEpisode = (id: string, delta: number) => {
    playHapticSound('click');
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const cur = (item.currentEpisode || 0) + delta;
        const nextEp = Math.max(0, item.totalEpisodes ? Math.min(item.totalEpisodes, cur) : cur);
        const status = item.totalEpisodes && nextEp >= item.totalEpisodes ? 'completed' : item.status;
        return { ...item, currentEpisode: nextEp, status, updatedAt: Date.now() };
      })
    );
  };

  const handleAddItem = (item: WatchlistItem) => {
    playHapticSound('launch');
    setItems((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
  };

  const filteredCollection = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      return true;
    });
  }, [items, statusFilter, typeFilter]);

  const statusColors: Record<WatchlistStatus, { bg: string; text: string; label: string }> = {
    watching: { bg: 'bg-emerald-500/20', text: 'text-emerald-300', label: 'Watching' },
    completed: { bg: 'bg-blue-500/20', text: 'text-blue-300', label: 'Completed' },
    plan: { bg: 'bg-purple-500/20', text: 'text-purple-300', label: 'Plan to Watch' },
    hold: { bg: 'bg-amber-500/20', text: 'text-amber-300', label: 'On Hold' },
    dropped: { bg: 'bg-rose-500/20', text: 'text-rose-300', label: 'Dropped' },
  };

  return (
    <div className="flex flex-col h-full min-h-0 select-none">
      {/* Navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-5 rounded-md bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
            <Film className="w-3 h-3 text-rose-400" />
          </div>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Watchlist
          </span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
            {items.length} titles
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSettings((prev) => !prev);
              setTmdbInput(tmdbApiKey);
            }}
            title="Watchlist Settings (TMDB API Key)"
            className={`ed-icon-btn ${showSettings ? '!bg-rose-500/20 !text-rose-400' : ''}`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Open Full Poster Wall in Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-rose-400" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* TMDB API Key Settings Panel */}
      {showSettings && (
        <div className="mx-2.5 mt-2 p-2.5 ed-card space-y-2 shrink-0 border border-white/10 bg-[#141414]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">TMDB API</span>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="password"
              value={tmdbInput}
              onChange={(e) => setTmdbInput(e.target.value)}
              placeholder="Paste TMDB API Key..."
              className="ed-search-input flex-1 !py-1.5 !text-xs font-mono"
            />
            <button
              type="button"
              onClick={handleSaveTmdbKey}
              className="px-3 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-[10px] font-bold transition-all cursor-pointer shrink-0"
            >
              Save
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px] text-zinc-400">
            <button
              type="button"
              onClick={() => void openExternalLink('https://www.themoviedb.org/settings/api')}
              className="text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Get TMDB API Key <ExternalLink className="w-2.5 h-2.5" />
            </button>
            {keySaveMessage && (
              <span className="text-emerald-400 font-semibold">{keySaveMessage}</span>
            )}
          </div>
        </div>
      )}

      {/* Search Input for AniList & Movies */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-3 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search AniList & TMDB (e.g. Inception, Dune)..."
            className="ed-search-input w-full pl-8 pr-3 !text-xs"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(['all', 'watching', 'plan', 'completed'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all shrink-0 capitalize ${
                  statusFilter === s
                    ? 'bg-rose-500 text-white font-bold'
                    : 'text-zinc-400 hover:text-white bg-white/[0.03]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {(['all', 'anime', 'movie', 'tv'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono uppercase ${
                  typeFilter === t ? 'text-rose-400 font-bold' : 'text-zinc-500'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Online Search API Dropdown Results */}
      {searchQuery.trim().length >= 2 && (
        <div className="mx-2.5 mb-2 ed-card p-2 border border-rose-500/30 space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar shrink-0">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 px-1 font-semibold">
            <span>Online Search Results</span>
            <div className="flex items-center gap-2">
              {!tmdbApiKey && (
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="text-[9px] text-amber-400 hover:underline cursor-pointer"
                >
                  + Add TMDB Key
                </button>
              )}
              {isSearchingApi && <span className="text-rose-400 animate-pulse">Searching...</span>}
            </div>
          </div>
          {searchResults.map((res) => (
            <div
              key={res.id}
              onClick={() => handleAddItem(res)}
              className="p-1.5 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                {res.posterUrl ? (
                  <img
                    src={res.posterUrl}
                    alt={res.title}
                    className="w-7 h-10 object-cover rounded-md shrink-0 bg-zinc-800"
                  />
                ) : (
                  <div className="w-7 h-10 rounded-md bg-zinc-800 flex items-center justify-center shrink-0">
                    <Film className="w-3.5 h-3.5 text-zinc-500" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{res.title}</div>
                  <div className="text-[10px] text-zinc-400 flex items-center gap-1.5">
                    <span className="uppercase font-mono text-[9px] text-rose-300">{res.type}</span>
                    {res.year && <span>• {res.year}</span>}
                    {res.score && <span className="text-amber-400 flex items-center gap-0.5">★ {res.score}</span>}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="px-2 py-1 rounded-full bg-rose-500/20 text-rose-300 hover:bg-rose-500 hover:text-white text-[10px] font-bold shrink-0 transition-colors"
              >
                + Add
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main Poster Grid / List */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5">
        {filteredCollection.length === 0 ? (
          <div className="ed-card p-6 text-center space-y-1.5 my-4">
            <Tv className="w-8 h-8 text-rose-400/60 mx-auto" />
            <div className="text-xs font-semibold text-white">Your Watchlist is empty</div>
            <div className="text-[10px] text-zinc-400">
              Type in the search box to add anime from AniList or series from TMDB!
            </div>
          </div>
        ) : isCentered ? (
          /* CENTER DOCK POSTER WALL VIEW (Large image cards with details on hover) */
          <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-3">
            {filteredCollection.map((item) => (
              <div
                key={item.id}
                onMouseEnter={() => setHoveredCard(item)}
                onMouseLeave={() => setHoveredCard(null)}
                className="group relative rounded-2xl overflow-hidden bg-[#141414] border border-white/[0.08] hover:border-rose-500/50 hover:shadow-[0_8px_24px_rgba(244,63,94,0.25)] transition-all duration-200 cursor-pointer aspect-2/3 flex flex-col justify-end"
              >
                <img
                  src={item.posterUrl || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=400'}
                  alt={item.title}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

                {/* Score Pill */}
                {item.score && (
                  <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-[10px] font-bold text-amber-400 flex items-center gap-0.5 border border-white/10">
                    <Star className="w-2.5 h-2.5 fill-current" />
                    <span>{item.score}</span>
                  </div>
                )}

                {/* Poster Card Footer */}
                <div className="relative p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const order: WatchlistStatus[] = ['plan', 'watching', 'completed', 'hold'];
                        const next = order[(order.indexOf(item.status) + 1) % order.length];
                        handleToggleStatus(item.id, next);
                      }}
                      title="Click badge to change status"
                      className={`px-2 py-0.5 rounded-full text-[8px] font-bold uppercase cursor-pointer hover:ring-1 hover:ring-white/40 transition-all ${statusColors[item.status].bg} ${statusColors[item.status].text}`}
                    >
                      {statusColors[item.status].label}
                    </button>
                    <span className="text-[9px] font-mono text-zinc-400 uppercase">{item.type}</span>
                  </div>
                  <div className="text-xs font-bold text-white truncate">{item.title}</div>
                </div>

                {/* Hover Popout Details */}
                <div className="absolute inset-0 p-3 bg-black/90 backdrop-blur-xs opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-between text-xs">
                  <div className="space-y-1.5 overflow-hidden">
                    <div className="font-bold text-white leading-tight">{item.title}</div>
                    <div className="text-[10px] text-zinc-400 leading-snug line-clamp-4">
                      {item.overview || 'No synopsis available.'}
                    </div>
                    {item.genres && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.genres.map((g) => (
                          <span key={g} className="px-1.5 py-0.2 rounded bg-white/10 text-[9px] text-zinc-300">
                            {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="flex items-center gap-1">
                      {(['watching', 'completed', 'plan'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleStatus(item.id, st);
                          }}
                          className={`flex-1 py-1 rounded text-[9px] font-bold capitalize transition-all ${
                            item.status === st ? 'bg-rose-500 text-white' : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                          }`}
                        >
                          {st === 'watching' ? 'Watch' : st === 'completed' ? 'Done' : 'Plan'}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between">
                      {item.sourceUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openExternalLink(item.sourceUrl!);
                          }}
                          className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          View Info
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteItem(item.id);
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* EDGE DOCK COMPACT LIST VIEW */
          <div className="space-y-2">
            {filteredCollection.map((item) => (
              <div
                key={item.id}
                className="p-2.5 rounded-2xl bg-white/5 hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-between gap-2.5 group transition-all"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={item.posterUrl || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=400'}
                    alt={item.title}
                    className="w-11 h-14 object-cover rounded-xl shrink-0 bg-zinc-800 shadow-sm"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">{item.title}</span>
                      {item.score && (
                        <span className="text-[9px] font-bold text-amber-400 shrink-0">
                          ★ {item.score}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const order: WatchlistStatus[] = ['plan', 'watching', 'completed', 'hold'];
                          const next = order[(order.indexOf(item.status) + 1) % order.length];
                          handleToggleStatus(item.id, next);
                        }}
                        title="Click badge to change status"
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase cursor-pointer hover:ring-1 hover:ring-white/40 transition-all ${statusColors[item.status].bg} ${statusColors[item.status].text}`}
                      >
                        {statusColors[item.status].label}
                      </button>
                      <span className="text-[9px] font-mono text-zinc-400 uppercase">{item.type}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    title="Remove from list"
                    className="ed-icon-btn hover:!text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default WatchlistExtension;
