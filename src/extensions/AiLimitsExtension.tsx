import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  KeyRound,
  RefreshCw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { AiProviderLimitInfo } from '../types';
import { ExtensionComponentProps } from './types';
import { getAiLimits, playHapticSound } from '../services/electronService';
import { ProviderLogo } from '../components/ProviderLogo';

export const DEEPSEEK_KEY_STORAGE = 'quickapps_deepseek_api_key_v1';

const PROVIDER_ACCENTS: Record<AiProviderLimitInfo['id'], string> = {
  claude: '#f97316',
  codex: '#10b981',
  antigravity: '#38bdf8',
  deepseek: '#6366f1',
  opencode: '#a855f7',
};

function formatCompactTokens(tokens: number): string {
  const safe = Number(tokens) || 0;
  if (!safe) return '0';
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}k`;
  return String(safe);
}

export const AiLimitsExtension: React.FC<ExtensionComponentProps> = ({ onBack, isCentered }) => {
  const [providers, setProviders] = useState<AiProviderLimitInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  const [selectedId, setSelectedId] = useState<AiProviderLimitInfo['id']>('antigravity');
  const [errorMsg, setErrorMsg] = useState('');
  const [deepseekKey, setDeepseekKey] = useState<string>(() => {
    try {
      return localStorage.getItem(DEEPSEEK_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [keySaved, setKeySaved] = useState(false);

  const refresh = useCallback(async (overrideKey?: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const key = (overrideKey !== undefined ? overrideKey : deepseekKey).trim();
      const list = await getAiLimits(key || undefined);
      if (Array.isArray(list) && list.length > 0) {
        const normalized = list.map((p) => ({
          ...p,
          tokensToday: Number(p.tokensToday) || 0,
          tokensAllTime: Number(p.tokensAllTime) || 0,
          costTodayUsd: Number(p.costTodayUsd) || 0,
          fiveHourPct: Number(p.fiveHourPct) || 0,
          sevenDayPct: Number(p.sevenDayPct) || 0,
          weeklyBars: Array.isArray(p.weeklyBars) && p.weeklyBars.length > 0 ? p.weeklyBars : [0, 0, 0, 0, 0, 0, 0],
          recentSessions: Array.isArray(p.recentSessions) ? p.recentSessions : [],
          sourceNote: p.sourceNote || (p.installed ? 'Local session detected' : 'Not detected locally'),
        }));
        setProviders(normalized);
        setSelectedId((curr) => {
          const currentExists = normalized.some((p) => p.id === curr && (p.installed || p.authenticated));
          if (currentExists) return curr;
          const firstInstalled = normalized.find((p) => p.installed || p.authenticated);
          return firstInstalled ? firstInstalled.id : normalized[0].id;
        });
      } else {
        setProviders([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read AI usage metrics.');
    } finally {
      setLoading(false);
    }
  }, [deepseekKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const displayedProviders = useMemo(() => {
    if (!onlyInstalled) return providers;
    const installed = providers.filter((p) => p.installed || p.authenticated);
    return installed.length > 0 ? installed : providers;
  }, [providers, onlyInstalled]);

  const activeProvider = useMemo(
    () =>
      displayedProviders.find((p) => p.id === selectedId) ||
      displayedProviders[0] ||
      providers[0] ||
      null,
    [displayedProviders, providers, selectedId]
  );

  const handleSaveDeepseekKey = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = deepseekKey.trim();
    try {
      localStorage.setItem(DEEPSEEK_KEY_STORAGE, clean);
    } catch {}
    setKeySaved(true);
    setTimeout(() => setKeySaved(false), 1500);
    setShowKeyInput(false);
    playHapticSound('launch');
    void refresh(clean);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-700 dark:text-white/80 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs">AI Limits</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOnlyInstalled((v) => !v)}
            className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] text-[10px] font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
          >
            {onlyInstalled ? 'Installed' : 'All 5'}
          </button>
          <button
            type="button"
            onClick={() => setShowKeyInput((v) => !v)}
            title="Set DeepSeek API Key"
            className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
              showKeyInput
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-100 dark:bg-[#14151a] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              void refresh();
            }}
            title="Refresh AI limits"
            className="p-1.5 rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* DeepSeek API Key Drawer */}
      {showKeyInput && (
        <form
          onSubmit={handleSaveDeepseekKey}
          className="px-4 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111216] flex items-center gap-2 shrink-0"
        >
          <input
            type="password"
            value={deepseekKey}
            onChange={(e) => setDeepseekKey(e.target.value)}
            placeholder="DeepSeek API Key (sk-...)"
            className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#18191f] border border-slate-200 dark:border-white/[0.1] text-[11px] text-slate-900 dark:text-white outline-none"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1"
          >
            {keySaved ? <Check className="w-3 h-3" /> : null}
            <span>Save</span>
          </button>
        </form>
      )}

      {/* Provider Pills */}
      <div className="px-4 pt-3 pb-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {displayedProviders.map((p) => {
          const active = activeProvider?.id === p.id;
          const accent = PROVIDER_ACCENTS[p.id];
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedId(p.id);
                playHapticSound('click');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 border transition-all cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-black dark:border-white shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-[#14151a] dark:text-zinc-300 dark:border-white/[0.08] dark:hover:text-white'
              }`}
            >
              <span
                style={{ backgroundColor: p.installed ? accent : '#94a3b8' }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
              />
              <ProviderLogo provider={p.id as any} className="w-3.5 h-3.5 shrink-0" />
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px]">
            {errorMsg}
          </div>
        )}

        {!activeProvider ? (
          <div className="p-8 text-center text-slate-500 dark:text-zinc-400">
            {loading ? 'Scanning installed AI providers...' : 'No AI provider data found.'}
          </div>
        ) : (
          <div className={isCentered ? 'grid grid-cols-1 lg:grid-cols-2 gap-3' : 'space-y-3'}>
            {/* Overview Card */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-white/[0.08] shadow-xs space-y-3 text-slate-900 dark:text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    style={{ backgroundColor: `${PROVIDER_ACCENTS[activeProvider.id]}1f` }}
                    className="w-10 h-10 rounded-xl flex items-center justify-center border border-slate-200 dark:border-white/10 shrink-0"
                  >
                    <ProviderLogo provider={activeProvider.id as any} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                      <span>{activeProvider.name}</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.08] text-[9px] font-mono text-slate-600 dark:text-zinc-300">
                        {activeProvider.planOrTier}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono truncate">
                      {activeProvider.sourceNote}
                    </div>
                  </div>
                </div>

                {activeProvider.balanceText ? (
                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[11px] font-mono font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                    {activeProvider.balanceText}
                  </span>
                ) : (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold shrink-0 ${
                      activeProvider.installed
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {activeProvider.installed ? 'Detected' : 'Not Found'}
                  </span>
                )}
              </div>

              {/* 5-Hour & 7-Day Meters */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#18191f] border border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-600 dark:text-zinc-400">{activeProvider.resetFiveHourText}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {activeProvider.fiveHourPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{
                        width: `${Math.min(100, activeProvider.fiveHourPct)}%`,
                        backgroundColor: PROVIDER_ACCENTS[activeProvider.id],
                      }}
                      className="h-full rounded-full transition-all"
                    />
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#18191f] border border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-600 dark:text-zinc-400">{activeProvider.resetSevenDayText}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {activeProvider.sevenDayPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{
                        width: `${Math.min(100, activeProvider.sevenDayPct)}%`,
                        backgroundColor: PROVIDER_ACCENTS[activeProvider.id],
                      }}
                      className="h-full rounded-full transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Today's Tokens & Spend */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06] text-center">
                <div>
                  <div className="text-[9px] text-slate-500 dark:text-zinc-500 uppercase font-semibold">Today</div>
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                    {formatCompactTokens(activeProvider.tokensToday)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-500 dark:text-zinc-500 uppercase font-semibold">Est. Cost</div>
                  <div className="text-xs font-mono font-bold text-amber-600 dark:text-amber-300">
                    ${activeProvider.costTodayUsd.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-slate-500 dark:text-zinc-500 uppercase font-semibold">All-Time</div>
                  <div className="text-xs font-mono font-bold text-slate-700 dark:text-zinc-300">
                    {formatCompactTokens(activeProvider.tokensAllTime)}
                  </div>
                </div>
              </div>
            </div>

            {/* 7-Day Activity Chart */}
            <div className="p-4 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-white/[0.08] shadow-xs space-y-2 text-slate-900 dark:text-white">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  7-Day Activity
                </span>
                <span className="font-mono text-slate-500 dark:text-zinc-500">local logs</span>
              </div>
              <div className="h-24 flex items-end gap-1.5 pt-2">
                {(() => {
                  const bars = Array.isArray(activeProvider.weeklyBars)
                    ? activeProvider.weeklyBars
                    : [0, 0, 0, 0, 0, 0, 0];
                  const maxVal = Math.max(1, ...bars);
                  const days = ['6d', '5d', '4d', '3d', '2d', '1d', 'Now'];
                  return bars.map((val, idx) => {
                    const hPct = val > 0 ? Math.max(12, Math.round((val / maxVal) * 100)) : 6;
                    const isToday = idx === bars.length - 1;
                    return (
                      <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          style={{
                            height: `${hPct}%`,
                            backgroundColor: isToday
                              ? PROVIDER_ACCENTS[activeProvider.id]
                              : val > 0
                                ? `${PROVIDER_ACCENTS[activeProvider.id]}66`
                                : undefined,
                          }}
                          className={`w-full rounded-t-md transition-all ${
                            val === 0 ? 'bg-slate-200 dark:bg-white/10' : ''
                          }`}
                          title={`${formatCompactTokens(val)} est. tokens`}
                        />
                        <span className="text-[8px] font-mono text-slate-400 dark:text-zinc-500">
                          {days[idx] || ''}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Recent Sessions */}
            <div
              className={`p-4 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-white/[0.08] shadow-xs space-y-2 text-slate-900 dark:text-white ${
                isCentered ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="text-[10px] font-semibold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-sky-500" />
                <span>Today&apos;s Sessions</span>
              </div>
              {activeProvider.recentSessions.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                  No local sessions recorded today.
                </p>
              ) : (
                <div className={isCentered ? 'grid grid-cols-2 gap-2' : 'space-y-1.5'}>
                  {activeProvider.recentSessions.map((s, idx) => (
                    <div
                      key={`${s.title}-${idx}`}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#18191f] border border-slate-200/80 dark:border-white/[0.05] text-[10px]"
                    >
                      <span className="truncate text-slate-800 dark:text-zinc-200 max-w-[180px] font-medium">
                        {s.title}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-zinc-400 shrink-0">
                        {formatCompactTokens(s.tokens)} · ${Number(s.costUsd || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AiLimitsExtension;
