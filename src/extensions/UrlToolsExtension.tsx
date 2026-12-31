import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Link2,
  Sparkles,
  Copy,
  Check,
  Scissors,
  ShieldCheck,
  ExternalLink,
  Trash2,
  ClipboardPaste,
  Loader2,
  Globe,
  SlidersHorizontal,
  Zap,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  captureClipboardNow,
  openExternalLink,
  runOcrPostAction,
} from '../services/electronService';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'utm_cid',
  'utm_reader',
  'utm_name',
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'twclid',
  'ttclid',
  'igshid',
  'igsh',
  'si',
  'feature',
  'mc_cid',
  'mc_eid',
  'mkt_tok',
  'yclid',
  '_hsenc',
  '_hsmi',
  'hsCtaTracking',
  'vero_id',
  'oly_enc_id',
  'oly_anon_id',
  'rb_clickid',
  's_kwcid',
  'spm',
  'scm',
  'ref',
  'ref_src',
  'ref_url',
  'source',
  'trk',
  'trkInfo',
  'lipi',
]);

interface UrlHistoryItem {
  id: string;
  originalUrl: string;
  cleanedUrl: string;
  shortUrl?: string;
  removedParams: string[];
  createdAt: number;
}

interface ParsedUrlParam {
  key: string;
  value: string;
  isTracker: boolean;
}

const STORAGE_KEY = 'edgedrop_urltools_history_v1';

function isTrackerParamName(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    TRACKING_PARAMS.has(lower) ||
    lower.startsWith('utm_') ||
    lower.startsWith('hsa_') ||
    lower.startsWith('matomo_') ||
    lower.startsWith('pk_') ||
    lower.startsWith('_ga')
  );
}

function analyzeAndCleanUrl(
  rawInput: string,
  customKeepKeys: Set<string>,
  customStripKeys: Set<string>
): {
  valid: boolean;
  hostname: string;
  originalUrl: string;
  cleanedUrl: string;
  allParams: ParsedUrlParam[];
  removedParams: string[];
  savedChars: number;
  savedPercent: number;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      hostname: '',
      originalUrl: '',
      cleanedUrl: '',
      allParams: [],
      removedParams: [],
      savedChars: 0,
      savedPercent: 0,
    };
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      throw new Error('Invalid hostname');
    }
    const removed: string[] = [];
    const allParams: ParsedUrlParam[] = [];

    // Normalize noisy Amazon product URLs
    if (/amazon\./i.test(parsed.hostname)) {
      const dpMatch = parsed.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (dpMatch) {
        parsed.pathname = `/dp/${dpMatch[1]}`;
      }
    }

    const entries = Array.from(parsed.searchParams.entries());
    for (const [key, value] of entries) {
      const autoTracker = isTrackerParamName(key);
      const shouldStrip = customStripKeys.has(key)
        ? true
        : customKeepKeys.has(key)
          ? false
          : autoTracker;

      allParams.push({ key, value, isTracker: autoTracker });
      if (shouldStrip) {
        removed.push(key);
        parsed.searchParams.delete(key);
      }
    }

    const cleanedUrl = parsed.toString();
    const savedChars = Math.max(0, withProto.length - cleanedUrl.length);
    const savedPercent =
      withProto.length > 0 ? Math.round((savedChars / withProto.length) * 100) : 0;

    return {
      valid: true,
      hostname: parsed.hostname.replace(/^www\./i, ''),
      originalUrl: withProto,
      cleanedUrl,
      allParams,
      removedParams: removed,
      savedChars,
      savedPercent,
    };
  } catch {
    return {
      valid: false,
      hostname: '',
      originalUrl: trimmed,
      cleanedUrl: trimmed,
      allParams: [],
      removedParams: [],
      savedChars: 0,
      savedPercent: 0,
    };
  }
}

export const UrlToolsExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [mode, setMode] = useState<'both' | 'cleaner' | 'shortener'>('both');
  const [inputUrl, setInputUrl] = useState('');
  const [clipboardUrlCandidate, setClipboardUrlCandidate] = useState<string | null>(null);
  const [provider, setProvider] = useState<'isgd' | 'vgd' | 'tinyurl'>('isgd');
  const [autoCleanBeforeShorten, setAutoCleanBeforeShorten] = useState(true);
  const [customKeepKeys, setCustomKeepKeys] = useState<Set<string>>(new Set());
  const [customStripKeys, setCustomStripKeys] = useState<Set<string>>(new Set());
  const [shortening, setShortening] = useState(false);
  const [shortUrlResult, setShortUrlResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);
  const [history, setHistory] = useState<UrlHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, 40)));
    } catch {
      // ignore
    }
  }, [history]);

  // Detect URL on clipboard when opened or focused
  useEffect(() => {
    const checkClipboard = async () => {
      try {
        const items = await captureClipboardNow();
        const latestLink = items.find(
          (i) => i.kind === 'link' || (i.text && /^https?:\/\/\S+$/i.test(i.text.trim()))
        );
        if (latestLink?.text) {
          const candidate = latestLink.text.trim();
          setClipboardUrlCandidate(candidate);
          setInputUrl((prev) => (prev.trim() ? prev : candidate));
        }
      } catch {
        // ignore
      }
    };
    void checkClipboard();
    window.addEventListener('focus', checkClipboard);
    return () => window.removeEventListener('focus', checkClipboard);
  }, []);

  const cleanResult = useMemo(
    () => analyzeAndCleanUrl(inputUrl, customKeepKeys, customStripKeys),
    [inputUrl, customKeepKeys, customStripKeys]
  );

  const toggleParamStrip = (param: ParsedUrlParam) => {
    const key = param.key;
    const isCurrentlyStripped = cleanResult.removedParams.includes(key);
    const nextKeep = new Set(customKeepKeys);
    const nextStrip = new Set(customStripKeys);
    if (isCurrentlyStripped) {
      nextStrip.delete(key);
      nextKeep.add(key);
    } else {
      nextKeep.delete(key);
      nextStrip.add(key);
    }
    setCustomKeepKeys(nextKeep);
    setCustomStripKeys(nextStrip);
    setShortUrlResult(null);
  };

  const handleCopy = async (text: string, label: string) => {
    if (!text) return;
    await runOcrPostAction(text, 'copy');
    setCopiedTarget(label);
    setTimeout(() => {
      setCopiedTarget((prev) => (prev === label ? null : prev));
    }, 1700);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const items = await captureClipboardNow();
      const firstText = items.find((i) => i.text?.trim())?.text?.trim();
      const text = firstText || (await navigator.clipboard.readText().catch(() => ''));
      if (text) {
        setInputUrl(text.trim());
        setCustomKeepKeys(new Set());
        setCustomStripKeys(new Set());
        setShortUrlResult(null);
        setErrorMsg(null);
      }
    } catch {
      // ignore
    }
  };

  const saveToHistory = (cleanedUrl: string, removedParams: string[], shortUrl?: string) => {
    if (!cleanResult.valid) return;
    setHistory((prev) => {
      const next: UrlHistoryItem = {
        id: `url-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        originalUrl: cleanResult.originalUrl,
        cleanedUrl,
        shortUrl,
        removedParams,
        createdAt: Date.now(),
      };
      return [next, ...prev.filter((item) => item.originalUrl !== cleanResult.originalUrl)].slice(
        0,
        40
      );
    });
  };

  const handleShortenUrl = async () => {
    if (!cleanResult.valid) {
      setErrorMsg('Please enter a valid URL first.');
      return;
    }
    setShortening(true);
    setErrorMsg(null);
    const targetUrl = autoCleanBeforeShorten ? cleanResult.cleanedUrl : cleanResult.originalUrl;

    try {
      let shortened = '';
      if (provider === 'tinyurl') {
        const res = await fetch(
          `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        shortened = (await res.text()).trim();
      } else if (provider === 'vgd') {
        const res = await fetch(
          `https://v.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        shortened = (await res.text()).trim();
      } else {
        const res = await fetch(
          `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        shortened = (await res.text()).trim();
      }

      if (!shortened.startsWith('http')) {
        const fallback = await fetch(
          `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`
        );
        shortened = (await fallback.text()).trim();
      }

      setShortUrlResult(shortened);
      saveToHistory(cleanResult.cleanedUrl, cleanResult.removedParams, shortened);
      await handleCopy(shortened, 'short');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not shorten URL.');
    } finally {
      setShortening(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 select-none">
      {/* Single-line icon navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-5 rounded-md bg-white/[0.08] border border-white/10 flex items-center justify-center shrink-0">
            <Link2 className="w-3 h-3 text-white" />
          </div>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            URL Tools
          </span>
          {cleanResult.valid && cleanResult.savedChars > 0 && (
            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white/[0.08] text-white border border-white/10">
              -{cleanResult.savedPercent}%
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handlePasteFromClipboard()}
            title="Paste URL from clipboard"
            className="ed-icon-btn !text-zinc-300 hover:!text-white"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setHistory([])}
              title="Clear URL history"
              className="ed-icon-btn hover:!text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Mode segmented control */}
      <div className="px-2.5 pt-2 shrink-0">
        <div className="ed-seg-track w-full flex">
          {(
            [
              { id: 'both', label: 'All-in-One' },
              { id: 'cleaner', label: 'Cleaner' },
              { id: 'shortener', label: 'Shortener' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`ed-seg-item flex-1 ${mode === tab.id ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 space-y-2">
        {/* Auto-detected Clipboard Banner if different from current input */}
        {clipboardUrlCandidate &&
          clipboardUrlCandidate !== inputUrl.trim() && (
            <button
              type="button"
              onClick={() => {
                setInputUrl(clipboardUrlCandidate);
                setShortUrlResult(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Zap className="w-3 h-3 text-zinc-400 shrink-0" />
                <span className="text-[10px] font-medium text-zinc-200 truncate font-mono">
                  Clipboard: {clipboardUrlCandidate}
                </span>
              </div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-white shrink-0 px-2 py-0.5 rounded-full bg-white/10">
                Use
              </span>
            </button>
          )}

        {/* Source URL Input Card */}
        <div className="ed-card p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Globe className="w-3 h-3 text-zinc-400 shrink-0" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300 truncate">
                {cleanResult.valid ? cleanResult.hostname : 'Input Link'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {inputUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setInputUrl('');
                    setShortUrlResult(null);
                    setErrorMsg(null);
                  }}
                  title="Clear input"
                  className="p-1 rounded-full text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="px-2 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-semibold text-zinc-200 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ClipboardPaste className="w-2.5 h-2.5" />
                Paste
              </button>
            </div>
          </div>

          <input
            type="text"
            value={inputUrl}
            onChange={(e) => {
              setInputUrl(e.target.value);
              setShortUrlResult(null);
              setErrorMsg(null);
            }}
            placeholder="Paste URL to clean or shorten..."
            className="ed-search-input !rounded-xl !py-2 !text-[11px] font-mono"
          />

          {/* Interactive Query Parameter Inspector */}
          {cleanResult.valid && cleanResult.allParams.length > 0 && (
            <div className="pt-1 space-y-1">
              <div className="flex items-center justify-between text-[9px] text-zinc-400">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-zinc-300">
                  <SlidersHorizontal className="w-2.5 h-2.5 text-zinc-400" />
                  Params ({cleanResult.allParams.length})
                </span>
                <span className="text-zinc-500">Toggle to keep/strip</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {cleanResult.allParams.map((param) => {
                  const stripped = cleanResult.removedParams.includes(param.key);
                  return (
                    <button
                      key={param.key}
                      type="button"
                      onClick={() => toggleParamStrip(param)}
                      title={`${param.key}=${param.value} (${stripped ? 'Stripped' : 'Kept'})`}
                      className={`px-2 py-0.5 rounded-full text-[9px] font-mono transition-all cursor-pointer border ${
                        stripped
                          ? 'bg-black/50 text-zinc-500 border-white/10 line-through opacity-70 hover:opacity-100'
                          : 'bg-white/10 text-white border-white/25 hover:bg-white/15'
                      }`}
                    >
                      {param.key}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Cleaned URL Output Card */}
        {(mode === 'both' || mode === 'cleaner') && cleanResult.valid && (
          <div className="ed-card p-2.5 space-y-2 border-white/15">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-white shrink-0" />
                <span className="text-[11px] font-bold text-white">Clean URL</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.08] text-zinc-200 border border-white/10">
                  {cleanResult.removedParams.length} stripped
                </span>
                {cleanResult.savedChars > 0 && (
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-400">
                    -{cleanResult.savedChars}c
                  </span>
                )}
              </div>
            </div>

            <div className="p-2 rounded-xl bg-black/60 border border-white/10 text-[11px] font-mono text-zinc-200 break-all select-all max-h-20 overflow-y-auto custom-scrollbar">
              {cleanResult.cleanedUrl}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  saveToHistory(cleanResult.cleanedUrl, cleanResult.removedParams);
                  void handleCopy(cleanResult.cleanedUrl, 'clean');
                }}
                className="flex-1 py-1.5 px-2.5 rounded-full bg-white text-black hover:bg-zinc-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                {copiedTarget === 'clean' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Clean
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void openExternalLink(cleanResult.cleanedUrl)}
                title="Open in Browser"
                className="ed-icon-btn !w-7 !h-7 bg-[#262626]"
              >
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Shortener Studio Card */}
        {(mode === 'both' || mode === 'shortener') && (
          <div className="ed-card p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span className="text-[11px] font-bold text-white">Shorten</span>
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'isgd', label: 'is.gd' },
                    { id: 'vgd', label: 'v.gd' },
                    { id: 'tinyurl', label: 'TinyURL' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProvider(p.id)}
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold transition-all cursor-pointer ${
                      provider === p.id
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white bg-white/[0.04]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between text-[10px] text-zinc-300 cursor-pointer px-0.5">
              <span>Clean trackers before shortening</span>
              <input
                type="checkbox"
                checked={autoCleanBeforeShorten}
                onChange={(e) => setAutoCleanBeforeShorten(e.target.checked)}
                className="accent-white rounded cursor-pointer"
              />
            </label>

            <button
              type="button"
              disabled={!cleanResult.valid || shortening}
              onClick={() => void handleShortenUrl()}
              className="w-full py-2 px-3 rounded-full bg-white text-black hover:bg-zinc-200 disabled:opacity-40 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
            >
              {shortening ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Shortening...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Shorten URL
                </>
              )}
            </button>

            {errorMsg && (
              <div className="text-[10px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-2.5 py-1.5">
                {errorMsg}
              </div>
            )}

            {shortUrlResult && (
              <div className="p-2 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-white truncate select-all">
                  {shortUrlResult}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(shortUrlResult, 'short')}
                    className="px-2.5 py-1 rounded-full bg-white text-black hover:bg-zinc-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedTarget === 'short' ? (
                      <>
                        <Check className="w-3 h-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openExternalLink(shortUrlResult)}
                    title="Open Link"
                    className="ed-icon-btn !w-6 !h-6"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Recent History */}
        {history.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="px-1 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                History ({history.length})
              </span>
            </div>
            {history.map((item) => {
              const primaryLink = item.shortUrl || item.cleanedUrl;
              const isCopied = copiedTarget === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => void handleCopy(primaryLink, item.id)}
                  className="ed-card p-2 cursor-pointer flex items-center justify-between gap-2 hover:border-white/20 transition-all group/item"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono font-semibold text-zinc-200 truncate">
                        {primaryLink}
                      </span>
                      {item.removedParams.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[8px] font-mono bg-white/[0.08] text-zinc-300 border border-white/10 shrink-0">
                          -{item.removedParams.length}
                        </span>
                      )}
                    </div>
                    <div className="text-[9px] font-mono text-zinc-500 truncate">
                      {item.originalUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="p-1.5 rounded-full bg-white/[0.05] text-zinc-300">
                      {isCopied ? (
                        <Check className="w-3 h-3 text-white" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setHistory((prev) => prev.filter((h) => h.id !== item.id));
                      }}
                      title="Delete link from history"
                      className="p-1.5 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-white/[0.08] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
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

export default UrlToolsExtension;
