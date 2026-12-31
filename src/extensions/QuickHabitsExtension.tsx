import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Flame,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { HabitItem } from '../types';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';

export const HABITS_STORAGE_KEY = 'quickapps_ext_habits_v1';
export const HABITS_CHANNEL = 'quickapps_habits_channel_v1';

export const HABIT_COLORS = [
  { id: 'emerald', hex: '#10b981', label: 'Emerald' },
  { id: 'sky', hex: '#38bdf8', label: 'Sky' },
  { id: 'amber', hex: '#f59e0b', label: 'Amber' },
  { id: 'rose', hex: '#f43f5e', label: 'Rose' },
  { id: 'violet', hex: '#a855f7', label: 'Violet' },
  { id: 'cyan', hex: '#06b6d4', label: 'Cyan' },
];

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRecentDateKeys(days: number): string[] {
  const keys: string[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    keys.push(toDateKey(d));
  }
  return keys;
}

export function getCurrentWeekKeys(): { key: string; label: string; isToday: boolean }[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = toDateKey(today);
  const dayOfWeek = (today.getDay() + 6) % 7; // Mon=0..Sun=6
  const monday = new Date(today);
  monday.setDate(today.getDate() - dayOfWeek);
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return labels.map((label, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const key = toDateKey(d);
    return { key, label, isToday: key === todayKey };
  });
}

export function computeStreak(completedDates: string[]): number {
  if (!completedDates.length) return 0;
  const set = new Set(completedDates);
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!set.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (set.has(toDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getDefaultHabits(): HabitItem[] {
  const recent = getRecentDateKeys(14);
  return [
    {
      id: 'habit-focus',
      name: 'Deep Focus',
      color: '#10b981',
      completedDates: [recent[4], recent[5], recent[7], recent[8], recent[10], recent[11], recent[12], recent[13]],
      createdAt: Date.now() - 86400000 * 14,
    },
    {
      id: 'habit-workout',
      name: 'Workout',
      color: '#38bdf8',
      completedDates: [recent[2], recent[6], recent[9], recent[11], recent[13]],
      createdAt: Date.now() - 86400000 * 10,
    },
    {
      id: 'habit-read',
      name: 'Read 20m',
      color: '#f59e0b',
      completedDates: [recent[8], recent[9], recent[10], recent[12]],
      createdAt: Date.now() - 86400000 * 7,
    },
  ];
}

export function loadHabitsFromStorage(): HabitItem[] {
  try {
    const raw = localStorage.getItem(HABITS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return getDefaultHabits();
}

export function saveAndBroadcastHabits(habits: HabitItem[]): void {
  try {
    localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(habits));
  } catch {}
  try {
    const ch = new BroadcastChannel(HABITS_CHANNEL);
    ch.postMessage({ type: 'SYNC', habits });
    ch.close();
  } catch {}
}

export const QuickHabitsExtension: React.FC<ExtensionComponentProps> = ({ onBack, isCentered }) => {
  const [habits, setHabits] = useState<HabitItem[]>(() => loadHabitsFromStorage());
  const [viewMode, setViewMode] = useState<'week' | 'grid'>('week');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [colorInput, setColorInput] = useState(HABIT_COLORS[0].hex);

  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(HABITS_CHANNEL);
      ch.onmessage = (event) => {
        if (event.data?.type === 'SYNC' && Array.isArray(event.data.habits)) {
          setHabits(event.data.habits);
        }
      };
    } catch {}
    return () => ch?.close();
  }, []);

  const updateHabits = (next: HabitItem[]) => {
    setHabits(next);
    saveAndBroadcastHabits(next);
  };

  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const weekDays = useMemo(() => getCurrentWeekKeys(), []);
  const gridDays = useMemo(() => getRecentDateKeys(isCentered ? 42 : 21), [isCentered]);

  const toggleDate = (habitId: string, dateKey: string) => {
    playHapticSound('click');
    const next = habits.map((h) => {
      if (h.id !== habitId) return h;
      const exists = h.completedDates.includes(dateKey);
      return {
        ...h,
        completedDates: exists
          ? h.completedDates.filter((d) => d !== dateKey)
          : [...h.completedDates, dateKey],
      };
    });
    updateHabits(next);
  };

  const handleSaveHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    playHapticSound('launch');
    if (editingId) {
      updateHabits(
        habits.map((h) => (h.id === editingId ? { ...h, name: trimmed, color: colorInput } : h))
      );
    } else {
      const created: HabitItem = {
        id: `habit-${Date.now()}`,
        name: trimmed,
        color: colorInput,
        completedDates: [],
        createdAt: Date.now(),
      };
      updateHabits([created, ...habits]);
    }
    setNameInput('');
    setColorInput(HABIT_COLORS[0].hex);
    setEditingId(null);
    setShowForm(false);
  };

  const handleStartEdit = (h: HabitItem) => {
    setEditingId(h.id);
    setNameInput(h.name);
    setColorInput(h.color);
    setShowForm(true);
    playHapticSound('click');
  };

  const handleDeleteHabit = (id: string) => {
    playHapticSound('click');
    updateHabits(habits.filter((h) => h.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setShowForm(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-600 dark:text-white/80 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs">QuickHabits</span>
        </button>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center p-0.5 rounded-full bg-slate-200/70 dark:bg-[#14151a] border border-black/[0.04] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                viewMode === 'week'
                  ? 'bg-white dark:bg-white text-black shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              Week
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-white text-black shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              Linear
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setNameInput('');
              setColorInput(HABIT_COLORS[habits.length % HABIT_COLORS.length].hex);
              setShowForm((v) => !v);
              playHapticSound('click');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black text-[10px] font-semibold cursor-pointer hover:opacity-90"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSaveHabit}
          className="p-3 border-b border-black/[0.06] dark:border-white/[0.08] bg-slate-50 dark:bg-[#111216] space-y-2.5 shrink-0"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-800 dark:text-white">
              {editingId ? 'Edit Habit' : 'New Habit'}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Habit name (e.g. Workout, Deep Work)..."
            autoFocus
            className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#18191f] border border-black/[0.08] dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-zinc-500 outline-none focus:border-white/30"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {HABIT_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorInput(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                  className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                    colorInput === c.hex
                      ? 'scale-125 border-slate-900 dark:border-white ring-2 ring-white/30'
                      : 'border-black/20 dark:border-white/20'
                  }`}
                />
              ))}
            </div>

            <button
              type="submit"
              className="px-3 py-1 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black text-[11px] font-semibold cursor-pointer"
            >
              {editingId ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      )}

      {/* Habits List */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 custom-scrollbar">
        {habits.length === 0 ? (
          <div className="ed-card p-6 text-center space-y-2">
            <Flame className="w-7 h-7 mx-auto text-amber-400" />
            <p className="text-xs font-semibold text-slate-800 dark:text-white">No habits yet</p>
            <p className="text-[10px] text-slate-500 dark:text-zinc-400">
              Add a habit to track colored weekwise streaks in the Edge, Center, and Top Notch.
            </p>
          </div>
        ) : (
          habits.map((habit) => {
            const streak = computeStreak(habit.completedDates);
            const doneToday = habit.completedDates.includes(todayKey);
            return (
              <div
                key={habit.id}
                style={{
                  borderColor: doneToday ? `${habit.color}55` : undefined,
                  boxShadow: doneToday ? `0 0 18px ${habit.color}18` : undefined,
                }}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.03] hover:dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.08] space-y-2.5 group transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleDate(habit.id, todayKey)}
                      style={{
                        backgroundColor: doneToday ? habit.color : 'transparent',
                        borderColor: habit.color,
                      }}
                      className="w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 cursor-pointer transition-all"
                      title={doneToday ? 'Completed today' : 'Mark today complete'}
                    >
                      {doneToday && <Check className="w-3 h-3 text-black stroke-[3]" />}
                    </button>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {habit.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      style={{ color: habit.color }}
                      className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-black/5 dark:bg-white/[0.05]"
                    >
                      <Flame className="w-3 h-3" />
                      {streak}d
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(habit)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white opacity-70 group-hover:opacity-100 cursor-pointer"
                      title="Edit habit"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHabit(habit.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-400 opacity-70 group-hover:opacity-100 cursor-pointer"
                      title="Delete habit"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {viewMode === 'week' ? (
                  <div className="grid grid-cols-7 gap-1.5">
                    {weekDays.map((day) => {
                      const done = habit.completedDates.includes(day.key);
                      return (
                        <button
                          key={day.key}
                          type="button"
                          onClick={() => toggleDate(habit.id, day.key)}
                          className="flex flex-col items-center gap-1 cursor-pointer group/day"
                          title={day.key}
                        >
                          <div
                            style={{
                              backgroundColor: done ? habit.color : 'rgba(255,255,255,0.06)',
                              boxShadow: done ? `0 0 10px ${habit.color}44` : undefined,
                            }}
                            className={`w-full h-5 rounded-md border transition-all ${
                              day.isToday
                                ? 'border-white/50'
                                : 'border-black/[0.06] dark:border-white/[0.06]'
                            }`}
                          />
                          <span
                            className={`text-[9px] font-mono ${
                              day.isToday
                                ? 'text-slate-900 dark:text-white font-bold'
                                : 'text-slate-400 dark:text-zinc-500'
                            }`}
                          >
                            {day.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {gridDays.map((key) => {
                      const done = habit.completedDates.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleDate(habit.id, key)}
                          title={key}
                          style={{
                            backgroundColor: done ? habit.color : 'rgba(255,255,255,0.06)',
                          }}
                          className={`w-3.5 h-3.5 rounded-[3px] border cursor-pointer transition-transform hover:scale-110 ${
                            key === todayKey
                              ? 'border-white/60'
                              : 'border-black/[0.06] dark:border-white/[0.05]'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default QuickHabitsExtension;
