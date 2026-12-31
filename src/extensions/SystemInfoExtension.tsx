import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  RefreshCw,
  Clock,
  User,
  Box,
  Video,
  Activity,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';

interface Info {
  platform: string;
  hostname: string;
  arch: string;
  cpu: string;
  cpuCount: number;
  totalMemory: number;
  freeMemory: number;
  uptime: number;
  homeDir: string;
  manufacturer?: string;
  model?: string;
  gpu?: string[];
}

const gb = (n: number) => `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;

export const SystemInfoExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  const [info, setInfo] = useState<Info | null>(() => {
    try {
      const s = localStorage.getItem('quickapps_system_info_cache_v1');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  const load = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const next = await window.electronAPI?.getSystemInfo?.(forceRefresh);
      if (next) {
        setInfo(next);
        localStorage.setItem('quickapps_system_info_cache_v1', JSON.stringify(next));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!info) void load();
  }, []);

  const usedMem = info ? Math.max(0, info.totalMemory - info.freeMemory) : 0;
  const memPct = info && info.totalMemory > 0 ? Math.round((usedMem / info.totalMemory) * 100) : 0;

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          title="Back to Extensions"
          onClick={onBack}
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">System Info</span>
        </button>
        <button
          type="button"
          title="Refresh System Specs"
          onClick={() => void load(true)}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Bento Grid */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {!info ? (
          <div className="text-center py-12 text-slate-400">Reading system hardware…</div>
        ) : (
          <div className={`grid gap-2.5 ${isCentered ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {/* Hero CPU Card */}
            <div className="col-span-2 p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-sky-500">
                  <Cpu className="w-4 h-4" />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Processor</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 text-[10px] font-mono font-bold">
                  {info.cpuCount} Threads · {info.arch}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                {info.cpu}
              </div>
            </div>

            {/* Device Card */}
            <div className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-400">
                <Box className="w-4 h-4" />
                <span className="text-[10px] font-bold uppercase tracking-wider">Device</span>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                {[info.manufacturer, info.model].filter(Boolean).join(' ') || 'Desktop PC'}
              </div>
              <div className="text-[10px] text-slate-400 font-mono">{info.hostname}</div>
            </div>

            {/* Hero RAM Card with Usage Bar */}
            <div className={`${isCentered ? 'col-span-2' : 'col-span-2'} p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-2`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-emerald-400">
                  <MemoryStick className="w-4 h-4" />
                  <span className="text-[10px] font-bold uppercase tracking-wider">Memory (RAM)</span>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums">
                  {memPct}% Used
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${memPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                <span>{gb(usedMem)} active</span>
                <span>{gb(info.freeMemory)} free / {gb(info.totalMemory)} total</span>
              </div>
            </div>

            {/* Uptime Card */}
            <div className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-1.5">
              <div className="flex items-center gap-1.5 text-rose-400">
                <Clock className="w-4 h-4" />
                <span className="text-[10px] font-bold uppercase tracking-wider">Session Uptime</span>
              </div>
              <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {Math.floor(info.uptime / 3600)}h {Math.floor((info.uptime % 3600) / 60)}m
              </div>
            </div>

            {/* GPU Card */}
            <div className={`${isCentered ? 'col-span-2' : 'col-span-2'} p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-1.5`}>
              <div className="flex items-center gap-1.5 text-purple-400">
                <Video className="w-4 h-4" />
                <span className="text-[10px] font-bold uppercase tracking-wider">Graphics Adapter</span>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white break-words">
                {info.gpu?.length ? info.gpu.join(' · ') : 'Integrated Graphics'}
              </div>
            </div>

            {/* OS Card */}
            <div className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] space-y-1.5">
              <div className="flex items-center gap-1.5 text-cyan-400">
                <Monitor className="w-4 h-4" />
                <span className="text-[10px] font-bold uppercase tracking-wider">OS Platform</span>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white uppercase">
                {info.platform}
              </div>
            </div>

            {/* Home Directory Card */}
            <div className={`${isCentered ? 'col-span-3' : 'col-span-2'} p-3 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.08] flex items-center justify-between gap-2`}>
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">Home</span>
                <span className="font-mono text-[11px] truncate text-slate-700 dark:text-zinc-300">
                  {info.homeDir}
                </span>
              </div>
              <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SystemInfoExtension;
