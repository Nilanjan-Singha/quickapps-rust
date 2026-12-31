import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, BellRing, Check, Clock, Plus, Trash2 } from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound, pushNotchNotification } from '../services/electronService';

export interface ReminderItem {
  id: string;
  title: string;
  dueAt: number;
  completed: boolean;
  notified: boolean;
  createdAt: number;
}

export const REMINDERS_STORAGE_KEY = 'quickapps_reminders_v1';

function toLocalDateTimeInput(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const RemindersExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [reminders, setReminders] = useState<ReminderItem[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(REMINDERS_STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });

  const [title, setTitle] = useState('');
  const [dueInput, setDueInput] = useState(() => toLocalDateTimeInput(Date.now() + 15 * 60000));
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
    } catch {}
  }, [reminders]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const handleAddReminder = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const dueMs = new Date(dueInput).getTime();
    if (Number.isNaN(dueMs)) return;

    playHapticSound('click');
    const item: ReminderItem = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: trimmed,
      dueAt: dueMs,
      completed: false,
      notified: false,
      createdAt: Date.now(),
    };
    setReminders((prev) => [item, ...prev].sort((a, b) => a.dueAt - b.dueAt));
    setTitle('');
    setDueInput(toLocalDateTimeInput(Date.now() + 15 * 60000));
  };

  const applyPresetMinutes = (mins: number) => {
    playHapticSound('click');
    setDueInput(toLocalDateTimeInput(Date.now() + mins * 60000));
  };

  const applyTomorrowMorning = () => {
    playHapticSound('click');
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    setDueInput(toLocalDateTimeInput(d.getTime()));
  };

  const upcoming = useMemo(
    () => reminders.filter((r) => !r.completed).sort((a, b) => a.dueAt - b.dueAt),
    [reminders]
  );

  const completed = useMemo(
    () => reminders.filter((r) => r.completed).sort((a, b) => b.dueAt - a.dueAt),
    [reminders]
  );

  const formatCountdown = (dueAt: number) => {
    const diff = dueAt - now;
    if (diff <= 0) return 'Due';
    const mins = Math.ceil(diff / 60000);
    if (mins < 60) return `in ${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `in ${hrs}h ${mins % 60}m`;
    return new Date(dueAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs text-slate-900 dark:text-zinc-100 select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="font-semibold text-xs">Reminders</span>
        </button>
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-mono text-[10px] font-bold">
            {upcoming.length} active
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
        {/* New Reminder Card */}
        <div className="p-3 rounded-2xl bg-white/70 dark:bg-[#16171a]/90 border border-black/[0.04] dark:border-white/[0.08] space-y-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAddReminder()}
            placeholder="Remind me to..."
            className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.08] text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-amber-400/50"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '+5m', mins: 5 },
              { label: '+15m', mins: 15 },
              { label: '+30m', mins: 30 },
              { label: '+1h', mins: 60 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPresetMinutes(p.mins)}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-amber-500/20 hover:text-amber-300 text-[10px] font-mono font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer transition-colors"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={applyTomorrowMorning}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-amber-500/20 hover:text-amber-300 text-[10px] font-semibold text-slate-600 dark:text-zinc-300 cursor-pointer transition-colors"
            >
              Tomorrow 9am
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="datetime-local"
              value={dueInput}
              onChange={(e) => setDueInput(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.08] text-[11px] font-mono text-slate-800 dark:text-zinc-200 outline-none"
            />
            <button
              type="button"
              onClick={handleAddReminder}
              disabled={!title.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-[11px] cursor-pointer disabled:opacity-40 transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Upcoming Reminders */}
        <div className="space-y-1.5">
          {upcoming.length === 0 && completed.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center gap-1.5 text-slate-400 dark:text-zinc-500">
              <Bell className="w-6 h-6 opacity-40" />
              <span className="text-[11px]">No reminders set. Alerts slide into the Mini Notch when due.</span>
            </div>
          ) : (
            upcoming.map((r) => {
              const isOverdue = r.dueAt <= now;
              return (
                <div
                  key={r.id}
                  className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                    isOverdue
                      ? 'bg-amber-500/10 border-amber-500/35'
                      : 'bg-white/70 dark:bg-[#16171a]/90 border-black/[0.04] dark:border-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        playHapticSound('click');
                        setReminders((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, completed: true } : x))
                        );
                      }}
                      className="w-4 h-4 rounded-full border border-amber-400/70 hover:bg-amber-400/20 flex items-center justify-center shrink-0 cursor-pointer"
                      title="Mark done"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-900 dark:text-zinc-100 truncate">
                        {r.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[9.5px] font-mono text-slate-500 dark:text-zinc-400">
                        <Clock className="w-2.5 h-2.5" />
                        <span>
                          {new Date(r.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className={isOverdue ? 'text-amber-400 font-bold' : ''}>
                          ({formatCountdown(r.dueAt)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void pushNotchNotification(r.title, 'Reminder')}
                      className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-amber-300 cursor-pointer"
                      title="Preview in Mini Notch"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReminders((prev) => prev.filter((x) => x.id !== r.id))}
                      className="p-1 rounded-lg hover:bg-rose-500/15 text-zinc-400 hover:text-rose-400 cursor-pointer"
                      title="Delete reminder"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Completed */}
        {completed.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 dark:text-zinc-500 px-1">
              <span>Completed ({completed.length})</span>
              <button
                type="button"
                onClick={() => setReminders((prev) => prev.filter((r) => !r.completed))}
                className="hover:text-rose-400 cursor-pointer"
              >
                Clear
              </button>
            </div>
            {completed.slice(0, 5).map((r) => (
              <div
                key={r.id}
                className="px-2.5 py-1.5 rounded-xl bg-white/40 dark:bg-zinc-900/40 flex items-center justify-between gap-2 opacity-60"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="text-[11px] line-through truncate">{r.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReminders((prev) => prev.filter((x) => x.id !== r.id))}
                  className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default RemindersExtension;
