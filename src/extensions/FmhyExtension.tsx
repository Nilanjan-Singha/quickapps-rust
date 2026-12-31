import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  Star,
  ExternalLink,
  Copy,
  Check,
  RotateCcw,
  Compass,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { FmhyEntry } from '../types';
import {
  fetchFmhyCatalog,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';
import { CachedLogo } from '../components/CachedLogo';

interface CategoryTemplate {
  id: string;
  label: string;
  keywords: string[];
}

const CATEGORY_INDEX: CategoryTemplate[] = [
  {
    id: 'movie',
    label: 'Movies & TV',
    keywords: ['movie', 'movies', 'film', 'cinema', 'tv', 'series', 'show', '4k', '1080p', 'stremio'],
  },
  {
    id: 'stream',
    label: 'Stream',
    keywords: ['stream', 'streaming', 'watch', 'live', 'aggregator', 'multi-server', 'auto-next'],
  },
  {
    id: 'anime',
    label: 'Anime',
    keywords: ['anime', 'manga', 'sub', 'dub', 'donghua', 'manhwa', 'anilist'],
  },
  {
    id: 'game',
    label: 'Gaming',
    keywords: ['game', 'gaming', 'repack', 'steam', 'rom', 'emulator', 'gog', 'pre-installed', 'multiplayer'],
  },
  {
    id: 'download',
    label: 'Download',
    keywords: ['download', 'ddl', 'torrent', 'magnet', 'debrid', 'usenet', 'direct', 'software'],
  },
  {
    id: 'music',
    label: 'Music',
    keywords: ['music', 'audio', 'spotify', 'flac', 'mp3', 'lossless', 'radio', 'ripping'],
  },
  {
    id: 'ai',
    label: 'AI',
    keywords: ['ai', 'llm', 'gpt', 'claude', 'chatbot', 'image generation', 'video generation', 'coding'],
  },
  {
    id: 'books',
    label: 'Books',
    keywords: ['books', 'ebook', 'pdf', 'epub', 'audiobook', 'manga', 'comics', 'textbook'],
  },
  {
    id: 'tools',
    label: 'Tools',
    keywords: ['tools', 'file', 'pdf', 'image', 'video', 'system', 'developer', 'editor'],
  },
  {
    id: 'privacy',
    label: 'Privacy',
    keywords: ['privacy', 'adblock', 'vpn', 'proxy', 'security', 'dns', 'antivirus'],
  },
];

function computeSectionPriority(entry: FmhyEntry, activeCategory: string | null): number {
  const sec = (entry.section || entry.category || '').toLowerCase();
  const sub = (entry.subcategory || entry.category || '').toLowerCase();

  if (activeCategory === 'movie' || activeCategory === 'stream') {
    if (sec === 'streaming sites' && sub.includes('stream aggregators')) return 120;
    if (sec === 'streaming sites' && (sub.includes('multi-server') || sub.includes('dedicated-server'))) return 110;
    if (sec === 'streaming sites') return 100;
    if (sec === 'specialty streaming' && (sub.includes('tv') || sub.includes('drama') || sub.includes('cartoon') || sub.includes('film') || sub.includes('classic'))) return 92;
    if (sec === 'live tv / sports' || sec === 'torrent apps' || sec === 'streaming apps') return 88;
    return 50;
  }

  if (activeCategory === 'anime') {
    if (sub.includes('anime streaming')) return 120;
    if (sub.includes('anime downloading') || sub.includes('anime torrenting')) return 105;
    if (sub.includes('manga')) return 95;
    return 60;
  }

  if (activeCategory === 'game') {
    if (sec === 'download games') return 120;
    if (sec === 'emulation / roms') return 110;
    if (sec === 'steam / epic' || sec === 'browser games' || sec === 'multiplayer tools') return 95;
    if (sec === 'gaming tools') return 80;
    return 60;
  }

  if (activeCategory === 'download') {
    if (sec === 'download sites' || sec === 'software sites' || sec === 'download directories') return 120;
    if (sec === 'torrent sites' || sec === 'torrent clients' || sec === 'debrid / leeches') return 110;
    if (sec === 'video download' || sec === 'download games') return 95;
    return 60;
  }

  if (activeCategory === 'music') {
    if (sec === 'audio streaming') return 120;
    if (sec === 'audio ripping' || sec === 'spotify tools') return 110;
    if (sec === 'radio streaming') return 95;
    return 65;
  }

  if (activeCategory === 'ai') {
    if (sec === 'ai chatbots') return 120;
    if (sec === 'image generation' || sec === 'video generation' || sec === 'ai coding tools') return 110;
    return 80;
  }

  if (activeCategory === 'books') {
    if (sec === 'ebooks') return 120;
    if (sec === 'educational books' || sec === 'audiobooks' || sec === 'visual media') return 105;
    return 70;
  }

  if (activeCategory === 'tools') {
    if (sec === 'file tools' || sec === 'pdf tools' || sec === 'file transfer') return 120;
    if (sec === 'image tools' || sec === 'video tools' || sec === 'system tools') return 110;
    return 80;
  }

  if (activeCategory === 'privacy') {
    if (sec === 'adblocking' || sec === 'privacy / security' || sec === 'web privacy') return 120;
    if (sec === 'vpn' || sec === 'proxy') return 105;
    return 80;
  }

  return 70;
}

function scoreEntry(
  entry: FmhyEntry,
  rawQuery: string,
  activeCategory: string | null,
  activeSubheading: string | null
): number {
  // 1. Strict category index check — prevents cross-category noise
  if (activeCategory && !entry.buzzwords.includes(activeCategory)) {
    return -1;
  }

  // 2. Strict subheading index check when a subheading pill is selected
  const subLabel = entry.subcategory || entry.section || entry.category;
  if (activeSubheading && subLabel !== activeSubheading) {
    return -1;
  }

  let score = computeSectionPriority(entry, activeCategory);
  if (entry.starred) score += 35;
  if (entry.id.startsWith('seed-')) score += 25;

  const q = rawQuery.trim().toLowerCase();
  if (!q) return score;

  const titleLower = entry.title.toLowerCase();
  const catLower = entry.category.toLowerCase();
  const descLower = entry.description.toLowerCase();
  const urlLower = entry.url.toLowerCase();
  const buzzLower = entry.buzzwords.join(' ').toLowerCase();

  // Check if user typed a category buzzword in the search box (e.g. "movie", "game", "anime")
  const tokens = q.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    let tokenScore = 0;

    if (titleLower === token) tokenScore += 120;
    else if (titleLower.startsWith(token)) tokenScore += 80;
    else if (titleLower.includes(token)) tokenScore += 55;

    if (catLower.includes(token)) tokenScore += 45;
    if (descLower.includes(token)) tokenScore += 30;
    if (urlLower.includes(token)) tokenScore += 20;
    if (buzzLower.includes(token)) tokenScore += 40;

    // Expand category keywords only for entries that belong to that category
    const matchedCat = CATEGORY_INDEX.find(
      (c) => c.id === token || c.keywords.includes(token)
    );
    if (matchedCat && entry.buzzwords.includes(matchedCat.id)) {
      tokenScore += 50;
    }

    // Character subsequence fuzzy match on title ONLY for 4+ char queries
    if (tokenScore === 0 && token.length >= 4) {
      let ti = 0;
      for (let i = 0; i < titleLower.length && ti < token.length; i++) {
        if (titleLower[i] === token[ti]) ti++;
      }
      if (ti === token.length) {
        tokenScore += 15;
      }
    }

    if (tokenScore === 0) return -1;
    score += tokenScore;
  }

  return score;
}

export const FmhyExtension: React.FC<ExtensionComponentProps> = ({ onBack, isCentered = false }) => {
  const [entries, setEntries] = useState<FmhyEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>('movie');
  const [activeSubheading, setActiveSubheading] = useState<string | null>(null);
  const [starredOnly, setStarredOnly] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadCatalog = async (force = false) => {
    setIsLoading(true);
    try {
      const res = await fetchFmhyCatalog(force);
      setEntries(res.entries);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
  }, []);

  // Dynamically extract the parsed Heading/Subheading Index for the active category
  const subheadingIndex = useMemo(() => {
    if (!activeCategory) return [];
    const counts = new Map<string, { count: number; priority: number }>();

    for (const e of entries) {
      if (!e.buzzwords.includes(activeCategory)) continue;
      const sub = e.subcategory || e.section || e.category;
      if (!sub) continue;
      const prev = counts.get(sub);
      const prio = computeSectionPriority(e, activeCategory);
      if (prev) {
        prev.count += 1;
        if (prio > prev.priority) prev.priority = prio;
      } else {
        counts.set(sub, { count: 1, priority: prio });
      }
    }

    return Array.from(counts.entries())
      .filter(([, meta]) => meta.count >= 2)
      .sort((a, b) => b[1].priority - a[1].priority || b[1].count - a[1].count)
      .slice(0, 12)
      .map(([name, meta]) => ({ name, count: meta.count }));
  }, [entries, activeCategory]);

  const filteredEntries = useMemo(() => {
    const scored: { entry: FmhyEntry; score: number }[] = [];
    for (const entry of entries) {
      if (starredOnly && !entry.starred) continue;
      const s = scoreEntry(entry, query, activeCategory, activeSubheading);
      if (s >= 0) {
        scored.push({ entry, score: s });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 80).map((item) => item.entry);
  }, [entries, query, activeCategory, activeSubheading, starredOnly]);

  const handleSelectCategory = (catId: string | null) => {
    setActiveCategory(catId);
    setActiveSubheading(null);
    playHapticSound('click');
  };

  const handleCopyUrl = async (item: FmhyEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      playHapticSound('click');
      setTimeout(() => {
        setCopiedId((curr) => (curr === item.id ? null : curr));
      }, 1500);
    } catch {
      // ignore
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
          <span className="font-semibold text-xs truncate">FMHY</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums">
            {filteredEntries.length}
          </span>
          <button
            type="button"
            title="Starred recommendations only"
            onClick={() => {
              setStarredOnly((v) => !v);
              playHapticSound('click');
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              starredOnly
                ? 'bg-amber-500/15 text-amber-500'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${starredOnly ? 'fill-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            title="Refresh live FMHY index"
            onClick={() => {
              playHapticSound('click');
              void loadCatalog(true);
            }}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Search Input */}
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-2.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              // Auto-switch category if user types an exact category buzzword
              const clean = val.trim().toLowerCase();
              const matched = CATEGORY_INDEX.find(
                (c) => c.id === clean || c.label.toLowerCase() === clean
              );
              if (matched && activeCategory !== matched.id) {
                setActiveCategory(matched.id);
                setActiveSubheading(null);
              }
            }}
            placeholder="Search movies, streaming, games, anime, tools..."
            className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.08] dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-1.5 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Tier 1: Main Category Index Pills */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORY_INDEX.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectCategory(active ? null : cat.id)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                    : 'bg-slate-100 dark:bg-zinc-900/80 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleSelectCategory(null)}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold shrink-0 transition-all cursor-pointer ${
              activeCategory === null
                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                : 'bg-slate-100 dark:bg-zinc-900/80 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All
          </button>
        </div>

        {/* Tier 2: Parsed Subheading Index from api.fmhy.net/single-page */}
        {subheadingIndex.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveSubheading(null);
                playHapticSound('click');
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 transition-all cursor-pointer border ${
                activeSubheading === null
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white border-black/15 dark:border-white/20 shadow-2xs'
                  : 'bg-transparent border-transparent text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300'
              }`}
            >
              All Sections
            </button>
            {subheadingIndex.map((sub) => {
              const active = activeSubheading === sub.name;
              return (
                <button
                  key={sub.name}
                  type="button"
                  onClick={() => {
                    setActiveSubheading(active ? null : sub.name);
                    playHapticSound('click');
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium shrink-0 transition-all cursor-pointer border ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white border-black/15 dark:border-white/20 shadow-2xs'
                      : 'bg-transparent border-transparent text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300'
                  }`}
                >
                  {sub.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Directory Entries */}
        {filteredEntries.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <Compass className="w-6 h-6 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              {isLoading ? 'Indexing FMHY directory...' : 'No matching sites in this section'}
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredEntries.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  playHapticSound('launch');
                  void openExternalLink(item.url);
                }}
                className="group flex items-center gap-2.5 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 transition-all cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 overflow-hidden border border-black/[0.04] dark:border-white/[0.06]">
                  <CachedLogo
                    title={item.title}
                    target={item.url}
                    category="websites"
                    imgClassName="w-4 h-4 object-contain rounded-sm pointer-events-none"
                    iconClassName="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[11px] text-slate-800 dark:text-zinc-100 truncate">
                      {item.title}
                    </span>
                    {item.starred && (
                      <Star className="w-2.5 h-2.5 text-amber-400 fill-amber-400 shrink-0" />
                    )}
                    {isCentered && (
                      <span className="ml-auto px-1.5 py-0.2 rounded text-[9px] font-medium bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 truncate max-w-[120px] shrink-0">
                        {item.subcategory || item.section || item.category}
                      </span>
                    )}
                  </div>
                  {isCentered && (
                    <div className="text-[10px] text-slate-400 dark:text-zinc-500 truncate mt-0.5">
                      {item.description}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    title="Copy URL"
                    onClick={(e) => void handleCopyUrl(item, e)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <div className="p-1 text-slate-400 group-hover:text-slate-800 dark:group-hover:text-white transition-colors">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default FmhyExtension;
