import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Gauge,
  ArrowDown,
  ArrowUp,
  Activity,
  Globe,
  Server,
  ExternalLink,
  RotateCcw,
  Trash2,
  Wifi,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { SpeedtestProgress, SpeedtestResult } from '../types';
import {
  openExternalLink,
  playHapticSound,
  runInternetSpeedtest,
  subscribeSpeedtestProgress,
} from '../services/electronService';

const SPEEDTEST_HISTORY_KEY = 'quickapps_speedtest_history_v1';

export const SpeedtestExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeedtestProgress>({
    phase: 'ping',
    pingMs: 0,
    jitterMs: 0,
    downloadMbps: 0,
    uploadMbps: 0,
    percent: 0,
  });
  const [latestResult, setLatestResult] = useState<SpeedtestResult | null>(null);
  const [history, setHistory] = useState<SpeedtestResult[]>(() => {
    try {
      const saved = localStorage.getItem(SPEEDTEST_HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SPEEDTEST_HISTORY_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // ignore
    }
  }, [history]);

  useEffect(() => {
    const unsub = subscribeSpeedtestProgress((p) => {
      setProgress(p);
    });
    return () => unsub();
  }, []);

  const handleStartTest = async () => {
    if (running) return;
    playHapticSound('launch');
    setRunning(true);
    setError(null);
    setProgress({
      phase: 'ping',
      pingMs: 0,
      jitterMs: 0,
      downloadMbps: 0,
      uploadMbps: 0,
      percent: 5,
    });

    try {
      const res = await runInternetSpeedtest();
      if (!res.success) {
        setError(res.error || 'Speedtest failed');
      } else {
        setLatestResult(res);
        setHistory((prev) => [res, ...prev.slice(0, 19)]);
        playHapticSound('launch');
      }
    } catch (err: any) {
      setError(err?.message || 'Speedtest failed');
    } finally {
      setRunning(false);
    }
  };

  const displayPing = running
    ? progress.pingMs
    : latestResult?.pingMs ?? history[0]?.pingMs ?? 0;
  const displayJitter = running
    ? progress.jitterMs
    : latestResult?.jitterMs ?? history[0]?.jitterMs ?? 0;
  const displayDownload = running
    ? progress.downloadMbps
    : latestResult?.downloadMbps ?? history[0]?.downloadMbps ?? 0;
  const displayUpload = running
    ? progress.uploadMbps
    : latestResult?.uploadMbps ?? history[0]?.uploadMbps ?? 0;

  const activeGaugeMbps = running
    ? progress.phase === 'upload'
      ? progress.uploadMbps
      : progress.downloadMbps
    : displayDownload;

  // Normalize gauge arc (0 to 500+ Mbps logarithmic scale)
  const gaugeRatio =
    activeGaugeMbps <= 0
      ? 0
      : Math.min(1, Math.log10(activeGaugeMbps + 1) / Math.log10(500));
  const arcRadius = isCentered ? 68 : 54;
  const arcCircumference = Math.PI * arcRadius;
  const arcOffset = arcCircumference * (1 - gaugeRatio);

  const getQualityGrade = (dl: number, ping: number) => {
    if (dl <= 0) return { label: 'Ready to Test', color: 'text-white/50' };
    if (dl >= 100 && ping <= 35) return { label: 'Ultra Fast • 4K & Gaming Ready', color: 'text-emerald-400' };
    if (dl >= 35 && ping <= 65) return { label: 'Very Good • HD Streaming & Calls', color: 'text-sky-400' };
    if (dl >= 10) return { label: 'Moderate • Standard Browsing', color: 'text-amber-400' };
    return { label: 'Slow Connection', color: 'text-rose-400' };
  };

  const quality = getQualityGrade(displayDownload, displayPing);

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-full text-slate-600 dark:text-white/80 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <Gauge className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-semibold text-xs truncate">Speedtest</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleStartTest}
            disabled={running}
            title="Run Speedtest"
            className="ed-icon-btn disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${running ? 'animate-spin text-cyan-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => openExternalLink('https://www.speedtest.net/')}
            title="Open Speedtest.net in Browser"
            className="ed-icon-btn cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setLatestResult(null);
                playHapticSound('click');
              }}
              title="Clear Speedtest History"
              className="ed-icon-btn hover:!text-[#ff6b6b] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className={`flex-1 overflow-y-auto py-3 space-y-3 ${isCentered ? 'px-5' : 'px-3'}`}>
        {/* Speedometer Gauge Card */}
        <div className="ed-card p-4 rounded-[18px] flex flex-col items-center text-center">
          <div className="relative flex flex-col items-center justify-center pt-1">
            <svg
              width={isCentered ? 168 : 136}
              height={isCentered ? 96 : 78}
              viewBox={isCentered ? '0 0 168 96' : '0 0 136 78'}
              className="overflow-visible"
            >
              <defs>
                <linearGradient id="speedtestGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#06b6d4" />
                  <stop offset="50%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#8b5cf6" />
                </linearGradient>
              </defs>
              {/* Background Semi-Circle Track */}
              <path
                d={
                  isCentered
                    ? 'M 16 84 A 68 68 0 0 1 152 84'
                    : 'M 14 68 A 54 54 0 0 1 122 68'
                }
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="10"
                strokeLinecap="round"
              />
              {/* Active Speed Arc */}
              <path
                d={
                  isCentered
                    ? 'M 16 84 A 68 68 0 0 1 152 84'
                    : 'M 14 68 A 54 54 0 0 1 122 68'
                }
                fill="none"
                stroke="url(#speedtestGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={arcCircumference}
                strokeDashoffset={arcOffset}
                className="transition-all duration-200 ease-out"
              />
            </svg>

            <div className="-mt-8 flex flex-col items-center">
              <div className="text-2xl font-mono font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                {activeGaugeMbps.toFixed(1)}
              </div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 dark:text-white/48">
                {running
                  ? progress.phase === 'ping'
                    ? 'Testing Ping...'
                    : progress.phase === 'download'
                      ? 'Mbps Download'
                      : 'Mbps Upload'
                  : 'Mbps'}
              </div>
            </div>
          </div>

          <div className={`mt-2 text-[10px] font-semibold ${quality.color}`}>
            {running ? `Testing (${progress.percent}%)` : quality.label}
          </div>

          {/* GO / Start Button */}
          <button
            type="button"
            onClick={handleStartTest}
            disabled={running}
            className={`mt-3 w-full py-2 px-4 rounded-full font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              running
                ? 'bg-cyan-500/20 text-cyan-300 cursor-wait'
                : 'bg-slate-900 text-white dark:bg-white dark:text-black hover:opacity-90 active:scale-[0.98]'
            }`}
          >
            <Wifi className={`w-3.5 h-3.5 ${running ? 'animate-pulse' : ''}`} />
            <span>{running ? `Running Speedtest (${progress.percent}%)` : 'Start Speedtest'}</span>
          </button>

          {error && (
            <div className="mt-2 text-[10px] text-rose-400 font-medium">{error}</div>
          )}
        </div>

        {/* Metrics Grid: Download, Upload, Ping, Jitter */}
        <div className="grid grid-cols-2 gap-2">
          <div className="ed-card p-2.5 rounded-[16px]">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-white/48 font-medium">
              <ArrowDown className="w-3 h-3 text-cyan-400" />
              <span>Download</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {displayDownload.toFixed(1)}
              </span>
              <span className="text-[9px] font-mono text-slate-400 dark:text-white/40">Mbps</span>
            </div>
          </div>

          <div className="ed-card p-2.5 rounded-[16px]">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-white/48 font-medium">
              <ArrowUp className="w-3 h-3 text-purple-400" />
              <span>Upload</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {displayUpload.toFixed(1)}
              </span>
              <span className="text-[9px] font-mono text-slate-400 dark:text-white/40">Mbps</span>
            </div>
          </div>

          <div className="ed-card p-2.5 rounded-[16px]">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-white/48 font-medium">
              <Activity className="w-3 h-3 text-emerald-400" />
              <span>Ping</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {displayPing.toFixed(0)}
              </span>
              <span className="text-[9px] font-mono text-slate-400 dark:text-white/40">ms</span>
            </div>
          </div>

          <div className="ed-card p-2.5 rounded-[16px]">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-white/48 font-medium">
              <Activity className="w-3 h-3 text-amber-400" />
              <span>Jitter</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {displayJitter.toFixed(1)}
              </span>
              <span className="text-[9px] font-mono text-slate-400 dark:text-white/40">ms</span>
            </div>
          </div>
        </div>

        {/* ISP & Speedtest.net Server Metadata */}
        {(latestResult || history[0]) && (
          <div className="ed-card p-3 rounded-[16px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-white/48">
                <Globe className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate font-medium text-slate-800 dark:text-white/85">
                  {(latestResult || history[0]).isp}
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-400 dark:text-white/48">
                {(latestResult || history[0]).clientIp}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-white/48 min-w-0">
                <Server className="w-3 h-3 text-purple-400 shrink-0" />
                <span className="truncate">
                  {(latestResult || history[0]).serverSponsor} • {(latestResult || history[0]).serverLocation}
                </span>
              </span>
            </div>
          </div>
        )}

        {/* Recent Speedtest History */}
        {history.length > 0 && (
          <div className="space-y-1.5">
            <div className="px-1 text-[10px] font-semibold text-slate-500 dark:text-white/48">
              Recent Tests ({history.length})
            </div>
            {history.slice(0, 6).map((item, idx) => (
              <div
                key={`${item.timestamp}-${idx}`}
                className="ed-card px-3 py-2 rounded-[14px] flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-2.5 font-mono">
                  <span className="text-cyan-400 font-semibold">↓{item.downloadMbps.toFixed(1)}</span>
                  <span className="text-purple-400 font-semibold">↑{item.uploadMbps.toFixed(1)}</span>
                  <span className="text-slate-400 dark:text-white/48">{item.pingMs.toFixed(0)}ms</span>
                </div>
                <span className="text-[10px] text-slate-400 dark:text-white/40 font-mono">
                  {new Date(item.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};


export default SpeedtestExtension;
