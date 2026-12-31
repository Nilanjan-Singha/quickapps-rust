import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  LayoutGrid,
  RefreshCw,
  Maximize2,
  Pin,
  AppWindow,
  Sparkles,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound, tilingApply, tilingListWindows } from '../services/electronService';

interface WindowItem {
  hwnd: string;
  processName: string;
  title: string;
}

const LAYOUT_BUTTONS: { id: string; label: string }[] = [
  { id: 'left', label: 'Left ½' },
  { id: 'right', label: 'Right ½' },
  { id: 'top', label: 'Top ½' },
  { id: 'bottom', label: 'Bottom ½' },
  { id: 'topLeft', label: 'Top-L ¼' },
  { id: 'topRight', label: 'Top-R ¼' },
  { id: 'bottomLeft', label: 'Bot-L ¼' },
  { id: 'bottomRight', label: 'Bot-R ¼' },
];

export const TilingManagerExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [windows, setWindows] = useState<WindowItem[]>([]);
  const [selectedHwnd, setSelectedHwnd] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [autoMode, setAutoMode] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const lastCountRef = useRef<number>(0);

  const loadWindows = useCallback(async () => {
    setLoading(true);
    try {
      const list = await tilingListWindows();
      setWindows(list || []);
      if (list && list.length > 0 && !list.some((w) => w.hwnd === selectedHwnd)) {
        setSelectedHwnd(list[0].hwnd);
      }
      return list || [];
    } finally {
      setLoading(false);
    }
  }, [selectedHwnd]);

  const runAutoTile = useCallback(async (listOverride?: WindowItem[]) => {
    const list = listOverride || (await tilingListWindows()) || [];
    if (list.length === 0) return;
    setWindows(list);
    playHapticSound('launch');

    const targets = list.slice(0, 4);
    let layouts: string[] = [];
    if (targets.length === 1) {
      layouts = ['maximize'];
    } else if (targets.length === 2) {
      layouts = ['left', 'right'];
    } else if (targets.length === 3) {
      layouts = ['left', 'topRight', 'bottomRight'];
    } else {
      layouts = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];
    }

    for (let i = 0; i < targets.length; i++) {
      await tilingApply(targets[i].hwnd, layouts[i]);
    }
    lastCountRef.current = list.length;
    setStatusMsg(`Auto-tiled ${targets.length} window${targets.length === 1 ? '' : 's'}`);
    setTimeout(() => setStatusMsg(''), 2400);
  }, []);

  useEffect(() => {
    void loadWindows();
  }, []);

  useEffect(() => {
    if (!autoMode) return;
    const timer = setInterval(async () => {
      const list = (await tilingListWindows()) || [];
      setWindows(list);
      if (list.length > 0 && list.length !== lastCountRef.current) {
        await runAutoTile(list);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [autoMode, runAutoTile]);

  const handleTile = async (layout: string) => {
    if (!selectedHwnd) return;
    playHapticSound('click');
    await tilingApply(selectedHwnd, layout);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">Tiling Manager</span>
        </button>
        <button
          type="button"
          onClick={() => void loadWindows()}
          title="Refresh Open Windows"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Automatic Tiling Card */}
        <div className="p-2.5 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-cyan-500/10 border border-emerald-500/25 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[11px] text-slate-800 dark:text-zinc-100 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                <span>Automatic Tiling</span>
              </div>
              <div className="text-[9px] text-slate-500 dark:text-zinc-400">
                Auto-arranges open windows into split or quadrant grid
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
              <span className="text-[9px] font-semibold text-slate-600 dark:text-zinc-300">Auto</span>
              <input
                type="checkbox"
                checked={autoMode}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoMode(next);
                  if (next) void runAutoTile();
                }}
                className="w-3.5 h-3.5 accent-emerald-500 cursor-pointer"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void runAutoTile()}
            className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Auto-Tile All Windows Now</span>
          </button>

          {statusMsg && (
            <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 text-center">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Manual Snap Controls */}
        <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <LayoutGrid className="w-3 h-3" /> Snap Selected Window
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {LAYOUT_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={!selectedHwnd}
                onClick={() => void handleTile(btn.id)}
                className="py-1.5 px-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-900 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              disabled={!selectedHwnd}
              onClick={() => void handleTile('center')}
              className="py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-900 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 text-[10px] font-semibold cursor-pointer disabled:opacity-40"
            >
              Center 72%
            </button>
            <button
              type="button"
              disabled={!selectedHwnd}
              onClick={() => void handleTile('maximize')}
              className="py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-900 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Maximize2 className="w-3 h-3" /> Max
            </button>
            <button
              type="button"
              disabled={!selectedHwnd}
              onClick={() => void handleTile('alwaysOnTop')}
              className="py-1.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-white text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Pin className="w-3 h-3" /> Topmost
            </button>
          </div>
        </div>

        {/* Open Windows List */}
        <div className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 px-0.5">
          Open Windows ({windows.length})
        </div>
        <div className="space-y-1">
          {windows.map((w) => (
            <button
              key={w.hwnd}
              type="button"
              onClick={() => {
                setSelectedHwnd(w.hwnd);
                playHapticSound('click');
              }}
              className={`w-full flex items-center gap-2 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                selectedHwnd === w.hwnd
                  ? 'border-slate-900 dark:border-zinc-100 bg-slate-900/5 dark:bg-white/10'
                  : 'border-black/[0.05] dark:border-white/[0.07] bg-white/70 dark:bg-zinc-900/70'
              }`}
            >
              <AppWindow className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[11px] truncate text-slate-800 dark:text-zinc-100">
                  {w.title}
                </div>
                <div className="text-[9px] text-slate-400">{w.processName}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default TilingManagerExtension;
