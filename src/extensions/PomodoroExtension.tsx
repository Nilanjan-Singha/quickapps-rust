import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Flame,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';
import { useSharedPomodoro } from '../services/pomodoroService';

type PomodoroMode = 'focus' | 'short-break' | 'long-break';

const MODE_CONFIG: Record<PomodoroMode, { defaultMinutes: number }> = {
  focus: { defaultMinutes: 25 },
  'short-break': { defaultMinutes: 5 },
  'long-break': { defaultMinutes: 15 },
};

const STORAGE_KEY = 'quickapps_ext_pomodoro_v1';

interface PomodoroStats {
  completedSessions: number;
  totalFocusMinutes: number;
  focusTask: string;
}

export const PomodoroExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const sharedPomo = useSharedPomodoro();
  const mode: PomodoroMode = sharedPomo.mode === 'focus' ? 'focus' : 'short-break';
  const customFocusMinutes = sharedPomo.focusMinutes;
  const secondsLeft = sharedPomo.secondsLeft;
  const isRunning = sharedPomo.isRunning;

  const [stats, setStats] = useState<PomodoroStats>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      completedSessions: 0,
      totalFocusMinutes: 0,
      focusTask: '',
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // ignore
    }
  }, [stats]);

  const totalDurationSeconds =
    mode === 'focus'
      ? customFocusMinutes * 60
      : MODE_CONFIG[mode].defaultMinutes * 60;

  const switchMode = (nextMode: PomodoroMode) => {
    sharedPomo.switchMode(nextMode === 'focus' ? 'focus' : 'break');
    playHapticSound('click');
  };

  const applyFocusPreset = (mins: number) => {
    sharedPomo.setCustomMinutes(mins);
    playHapticSound('click');
  };

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const progress = Math.max(
    0,
    Math.min(1, 1 - secondsLeft / Math.max(1, totalDurationSeconds))
  );

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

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
          <span className="font-semibold text-xs truncate">Pomodoro</span>
        </button>

        <span
          title="Completed sessions"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 tabular-nums shrink-0"
        >
          <Flame className="w-3 h-3" />
          <span>{stats.completedSessions}</span>
        </span>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
          {(['focus', 'short-break', 'long-break'] as PomodoroMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => switchMode(m)}
              className={`py-1 px-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                mode === m
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              {m === 'focus' ? 'Focus' : m === 'short-break' ? '5m' : '15m'}
            </button>
          ))}
        </div>

        {/* Circular Timer Display */}
        <div className="relative flex flex-col items-center justify-center py-3 px-2 rounded-2xl bg-white/75 dark:bg-zinc-900/70 border border-black/[0.05] dark:border-white/[0.07] shadow-xs">
          <div className="relative w-32 h-32 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 128 128">
              <circle
                cx="64"
                cy="64"
                r={radius}
                strokeWidth="7"
                fill="none"
                className="stroke-slate-200/80 dark:stroke-zinc-800"
              />
              <circle
                cx="64"
                cy="64"
                r={radius}
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-300 ${
                  mode === 'focus'
                    ? 'stroke-rose-500 drop-shadow-[0_0_8px_rgba(244,63,94,0.45)]'
                    : 'stroke-emerald-500 drop-shadow-[0_0_8px_rgba(16,185,129,0.45)]'
                }`}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                  mode === 'focus'
                    ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${mode === 'focus' ? 'bg-rose-500' : 'bg-emerald-500'} ${isRunning ? 'animate-pulse' : ''}`} />
                {mode === 'focus' ? 'Focus' : 'Break'}
              </span>
              <span className="text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white">
                {formattedTime}
              </span>
            </div>
          </div>

          {/* Primary Icon Controls */}
          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              title="Reset"
              onClick={() => {
                sharedPomo.resetTimer();
              }}
              className="p-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              title={isRunning ? 'Pause' : 'Start'}
              onClick={() => {
                sharedPomo.toggleRunning();
              }}
              className={`p-2.5 rounded-xl text-white shadow-sm transition-all active:scale-95 cursor-pointer ${
                mode === 'focus'
                  ? 'bg-rose-500 hover:bg-rose-600 shadow-rose-500/25'
                  : 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25'
              }`}
            >
              {isRunning ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>

            <button
              type="button"
              title="Skip"
              onClick={() => {
                sharedPomo.switchMode(sharedPomo.mode === 'focus' ? 'break' : 'focus');
              }}
              className="p-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Duration Presets */}
        <div className="grid grid-cols-4 gap-1.5">
          {[15, 25, 45, 60].map((mins) => (
            <button
              key={mins}
              type="button"
              title={`${mins} minutes`}
              onClick={() => applyFocusPreset(mins)}
              className={`py-1.5 rounded-xl text-[11px] font-mono font-semibold border transition-all cursor-pointer ${
                mode === 'focus' && customFocusMinutes === mins
                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-xs'
                  : 'bg-white/70 dark:bg-zinc-900/70 text-slate-700 dark:text-zinc-300 border-black/[0.05] dark:border-white/[0.06] hover:bg-white dark:hover:bg-zinc-800'
              }`}
            >
              {mins}m
            </button>
          ))}
        </div>

        {/* Minimal Task Input */}
        <input
          type="text"
          value={stats.focusTask}
          onChange={(e) => setStats((prev) => ({ ...prev, focusTask: e.target.value }))}
          placeholder="Focus note..."
          className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-100/80 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
        />
      </div>
    </div>
  );
};

export default PomodoroExtension;
