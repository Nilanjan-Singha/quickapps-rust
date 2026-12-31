import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  Check,
  Trash2,
  Flag,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound, broadcastTasksUpdate, subscribeTasksUpdates } from '../services/electronService';

type TaskPriority = 'high' | 'med' | 'low';

interface QuickTaskItem {
  id: string;
  title: string;
  completed: boolean;
  priority: TaskPriority;
  createdAt: number;
}

const STORAGE_KEY = 'quickapps_ext_tasks_v1';

const DEFAULT_TASKS: QuickTaskItem[] = [
  {
    id: 'task-1',
    title: 'Review pull requests',
    completed: false,
    priority: 'high',
    createdAt: Date.now() - 3600000,
  },
  {
    id: 'task-2',
    title: 'Ship sprint build',
    completed: false,
    priority: 'med',
    createdAt: Date.now() - 1800000,
  },
];

export const TasksExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [tasks, setTasks] = useState<QuickTaskItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_TASKS;
  });

  const [newTitle, setNewTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('med');
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');

  useEffect(() => {
    const unsub = subscribeTasksUpdates((updated) => {
      setTasks(updated);
    });
    return () => unsub();
  }, []);

  const saveAndBroadcast = (updated: QuickTaskItem[]) => {
    setTasks(updated);
    broadcastTasksUpdate(updated);
  };

  const completedCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);
  const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (filter === 'active') return !t.completed;
        if (filter === 'done') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const pOrder: Record<TaskPriority, number> = { high: 0, med: 1, low: 2 };
        return pOrder[a.priority] - pOrder[b.priority];
      });
  }, [tasks, filter]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const item: QuickTaskItem = {
      id: `t-${Date.now()}`,
      title: newTitle.trim(),
      completed: false,
      priority,
      createdAt: Date.now(),
    };
    saveAndBroadcast([item, ...tasks]);
    setNewTitle('');
    playHapticSound('launch');
  };

  const toggleTask = (id: string) => {
    const updated = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    saveAndBroadcast(updated);
    playHapticSound('click');
  };

  const deleteTask = (id: string) => {
    const updated = tasks.filter((t) => t.id !== id);
    saveAndBroadcast(updated);
    playHapticSound('click');
  };

  const clearCompleted = () => {
    const updated = tasks.filter((t) => !t.completed);
    saveAndBroadcast(updated);
    playHapticSound('click');
  };

  const cyclePriority = () => {
    setPriority((prev) => (prev === 'low' ? 'med' : prev === 'med' ? 'high' : 'low'));
    playHapticSound('click');
  };

  const priorityBadge = (p: TaskPriority) => {
    if (p === 'high') return 'bg-rose-500/15 text-rose-500 border-rose-500/20';
    if (p === 'med') return 'bg-amber-500/15 text-amber-500 border-amber-500/20';
    return 'bg-sky-500/15 text-sky-500 border-sky-500/20';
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
          <span className="font-semibold text-xs truncate">Tasks</span>
        </button>

        <span className="text-[10px] font-mono font-semibold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
          {completedCount}/{tasks.length}
        </span>
      </div>

      {/* Thin Progress Line */}
      <div className="w-full h-1 bg-slate-200/70 dark:bg-zinc-800 shrink-0">
        <div
          className="h-full bg-slate-900 dark:bg-zinc-100 transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Add Task Form */}
        <form onSubmit={handleAddTask} className="flex items-center gap-1.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New task..."
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={cyclePriority}
            title={`Priority: ${priority.toUpperCase()}`}
            className={`p-1.5 rounded-xl border transition-colors shrink-0 cursor-pointer ${priorityBadge(priority)}`}
          >
            <Flag className="w-3.5 h-3.5" />
          </button>
          <button
            type="submit"
            title="Add task"
            disabled={!newTitle.trim()}
            className="p-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        {/* Filter Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-900/80">
            {(['all', 'active', 'done'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold capitalize transition-colors cursor-pointer ${
                  filter === f
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {completedCount > 0 && (
            <button
              type="button"
              title="Clear completed"
              onClick={clearCompleted}
              className="p-1 rounded-md text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Tasks List */}
        <div className="space-y-1.5">
          {filteredTasks.map((task) => (
            <div
              key={task.id}
              onClick={() => toggleTask(task.id)}
              className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all cursor-pointer ${
                task.completed
                  ? 'opacity-55 bg-slate-50/60 dark:bg-zinc-900/40 border-black/[0.03] dark:border-white/[0.04]'
                  : 'bg-white/80 dark:bg-zinc-900/80 hover:bg-white dark:hover:bg-zinc-800 border-black/[0.05] dark:border-white/[0.07] shadow-xs'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div
                  className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                    task.completed
                      ? 'bg-slate-900 border-slate-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900'
                      : 'border-slate-300 dark:border-zinc-600'
                  }`}
                >
                  {task.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </div>
                <span
                  className={`text-xs truncate ${
                    task.completed
                      ? 'line-through text-slate-400 dark:text-zinc-500'
                      : 'font-medium text-slate-800 dark:text-zinc-100'
                  }`}
                >
                  {task.title}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <span
                  title={`Priority: ${task.priority}`}
                  className={`w-2 h-2 rounded-full ${
                    task.priority === 'high'
                      ? 'bg-rose-500'
                      : task.priority === 'med'
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                  }`}
                />
                <button
                  type="button"
                  title="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteTask(task.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
export default TasksExtension;
