import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Cpu,
  Network,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';

interface ProcessEntry {
  ProcessId: number;
  Name: string;
  ExecutablePath?: string;
  WorkingSetSize?: number;
  Ports?: number[];
}

interface PortEntry {
  LocalAddress: string;
  LocalPort: number;
  OwningProcess: number;
}

function formatMemoryMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(mb))} MB`;
}

export const ProcessFinderExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'processes' | 'ports'>('processes');
  const [processes, setProcesses] = useState<ProcessEntry[]>([]);
  const [ports, setPorts] = useState<PortEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [killingPid, setKillingPid] = useState<number | null>(null);

  const load = async (searchOverride?: string) => {
    setLoading(true);
    setError('');
    try {
      const r = await window.electronAPI?.utilityProcesses(
        searchOverride !== undefined ? searchOverride : ''
      );
      if (r && !r.success && r.error) {
        setError(r.error);
      }
      setProcesses(Array.isArray(r?.processes) ? r.processes : []);
      setPorts(Array.isArray(r?.ports) ? r.ports : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list processes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load('');
  }, []);

  const processByPid = useMemo(() => {
    const map = new Map<number, ProcessEntry>();
    for (const p of processes) {
      map.set(Number(p.ProcessId), p);
    }
    return map;
  }, [processes]);

  const filteredProcesses = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = [...processes].sort(
      (a, b) => (Number(b.WorkingSetSize) || 0) - (Number(a.WorkingSetSize) || 0)
    );
    if (!needle) return sorted;
    return sorted.filter((p) => {
      const portsStr = (p.Ports || []).join(' ');
      return `${p.Name || ''} ${p.ExecutablePath || ''} ${p.ProcessId || ''} ${portsStr}`
        .toLowerCase()
        .includes(needle);
    });
  }, [processes, query]);

  const filteredPorts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const dedup = new Map<string, PortEntry>();
    for (const p of ports) {
      const key = `${p.LocalPort}-${p.OwningProcess}`;
      if (!dedup.has(key)) dedup.set(key, p);
    }
    const list = Array.from(dedup.values()).sort(
      (a, b) => Number(a.LocalPort) - Number(b.LocalPort)
    );
    if (!needle) return list;
    return list.filter((item) => {
      const owner = processByPid.get(Number(item.OwningProcess));
      return `${item.LocalPort} ${item.LocalAddress} ${item.OwningProcess} ${owner?.Name || ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [ports, query, processByPid]);

  const executeKill = async (pid: number, name: string) => {
    setKillingPid(pid);
    setError('');
    setStatus('');
    playHapticSound('click');
    try {
      const result = await window.electronAPI?.killProcess(pid);
      if (result?.success) {
        setStatus(`Terminated ${name} (PID ${pid})`);
        setConfirmPid(null);
        await load('');
      } else {
        setError(result?.error || `Could not terminate ${name} (${pid}).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to terminate process.');
    } finally {
      setKillingPid(null);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Process Finder</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <span
            title={`${processes.length} running processes`}
            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums"
          >
            {processes.length}
          </span>
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              void load('');
            }}
            title="Refresh processes and ports"
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Search & Mode Tabs */}
      <div className="p-3.5 pb-2 space-y-2 shrink-0">
        <div className="flex items-center gap-2 rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] px-2.5 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void load('')}
            placeholder="Search process name, PID, or port (e.g. 3000)..."
            className="min-w-0 flex-1 bg-transparent text-[11px] text-slate-900 dark:text-zinc-100 outline-none placeholder:text-slate-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => {
              setTab('processes');
              playHapticSound('click');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
              tab === 'processes'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
            }`}
          >
            <Cpu className="w-3 h-3" />
            <span>Processes ({filteredProcesses.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('ports');
              playHapticSound('click');
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
              tab === 'ports'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
            }`}
          >
            <Network className="w-3 h-3" />
            <span>Listening Ports ({filteredPorts.length})</span>
          </button>
        </div>

        {status && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
            {status}
          </div>
        )}
        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-2.5 py-1.5 text-[10px] text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}
      </div>

      {/* Scrollable Process / Port List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 pb-3.5 space-y-1">
        {loading && processes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-400 dark:text-zinc-500">
            <RefreshCw className="w-5 h-5 animate-spin mb-2" />
            <span className="text-[10px]">Inspecting active processes & TCP ports...</span>
          </div>
        ) : tab === 'processes' ? (
          filteredProcesses.slice(0, 200).map((p, i) => {
            const pid = Number(p.ProcessId);
            const isConfirming = confirmPid === pid;
            return (
              <div
                key={`${pid}-${i}`}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.05] dark:border-white/[0.06] hover:border-black/[0.1] dark:hover:border-white/[0.12] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[11px] truncate text-slate-800 dark:text-zinc-100">
                      {p.Name || 'Unknown'}
                    </span>
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 font-mono text-[9px] text-slate-500 dark:text-zinc-400">
                      PID {pid}
                    </span>
                    {p.Ports && p.Ports.length > 0 && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-indigo-500/15 font-mono text-[9px] text-indigo-600 dark:text-indigo-400">
                        :{p.Ports.slice(0, 2).join(', :')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[9px] text-slate-400 dark:text-zinc-500">
                    <span className="font-mono">{formatMemoryMb(p.WorkingSetSize)}</span>
                    {p.ExecutablePath && (
                      <span className="truncate" title={p.ExecutablePath}>
                        • {p.ExecutablePath}
                      </span>
                    )}
                  </div>
                </div>

                {isConfirming ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={killingPid === pid}
                      onClick={() => void executeKill(pid, p.Name || 'Process')}
                      className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-semibold hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
                    >
                      {killingPid === pid ? '...' : 'Kill'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPid(null)}
                      className="px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[10px] cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={killingPid === pid}
                    onClick={() => {
                      setConfirmPid(pid);
                      playHapticSound('click');
                    }}
                    title={`Terminate ${p.Name} (PID ${pid})`}
                    className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        ) : filteredPorts.length === 0 ? (
          <div className="py-10 text-center text-[10px] text-slate-400 dark:text-zinc-500">
            No matching listening TCP ports found.
          </div>
        ) : (
          filteredPorts.slice(0, 200).map((item, idx) => {
            const pid = Number(item.OwningProcess);
            const owner = processByPid.get(pid);
            const name = owner?.Name || `PID ${pid}`;
            const isConfirming = confirmPid === pid;
            return (
              <div
                key={`${item.LocalPort}-${pid}-${idx}`}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.05] dark:border-white/[0.06]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 font-mono font-bold text-[10px] text-indigo-600 dark:text-indigo-400">
                      :{item.LocalPort}
                    </span>
                    <span className="font-semibold text-[11px] truncate text-slate-800 dark:text-zinc-100">
                      {name}
                    </span>
                    <span className="font-mono text-[9px] text-slate-400">PID {pid}</span>
                  </div>
                  <div className="text-[9px] text-slate-400 dark:text-zinc-500 truncate mt-0.5">
                    {item.LocalAddress}:{item.LocalPort}
                    {owner?.ExecutablePath ? ` • ${owner.ExecutablePath}` : ''}
                  </div>
                </div>

                {isConfirming ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={killingPid === pid}
                      onClick={() => void executeKill(pid, name)}
                      className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-semibold hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
                    >
                      {killingPid === pid ? '...' : 'Kill'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPid(null)}
                      className="px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[10px] cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={killingPid === pid}
                    onClick={() => {
                      setConfirmPid(pid);
                      playHapticSound('click');
                    }}
                    title={`Free port ${item.LocalPort} by terminating ${name}`}
                    className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default ProcessFinderExtension;
