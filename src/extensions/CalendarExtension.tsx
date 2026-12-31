import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Link2,
  RefreshCw,
  Video,
  LogOut,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  googleFetch,
  oauthConnect,
  oauthDisconnect,
  oauthStatus,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

interface CalendarTask {
  id: string;
  title: string;
  completed: boolean;
}

interface GoogleCalEvent {
  id: string;
  summary: string;
  startIso: string;
  endIso?: string;
  meetLink?: string;
}

const STORAGE_KEY = 'quickapps_ext_calendar_tasks_v1';
const G_CLIENT_KEY = 'quickapps_google_oauth_client_v1';
const G_EVENTS_CACHE_KEY = 'quickapps_google_calendar_events_v1';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const CalendarExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [tasksByDate, setTasksByDate] = useState<Record<string, CalendarTask[]>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // Start with an empty calendar when stored data is unavailable.
    }
    return {};
  });
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [gConnected, setGConnected] = useState(false);
  const [gEmail, setGEmail] = useState('');
  const [gEvents, setGEvents] = useState<GoogleCalEvent[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(G_EVENTS_CACHE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [clientId, setClientId] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(G_CLIENT_KEY) || '{}').clientId || '';
    } catch {
      return '';
    }
  });
  const [clientSecret, setClientSecret] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(G_CLIENT_KEY) || '{}').clientSecret || '';
    } catch {
      return '';
    }
  });
  const [gLoading, setGLoading] = useState(false);
  const [gError, setGError] = useState('');

  const eventDateKey = (startIso: string): string => {
    if (!startIso) return '';
    if (startIso.includes('T')) {
      const d = new Date(startIso);
      if (!Number.isNaN(d.getTime())) return toDateKey(d);
    }
    return startIso.slice(0, 10);
  };

  const syncGoogleCalendar = async () => {
    setGLoading(true);
    setGError('');
    try {
      const st = await oauthStatus('google');
      setGConnected(Boolean(st.connected));
      setGEmail(st.email || '');
      if (!st.connected) return;
      const start = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).toISOString();
      const end = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 2, 0).toISOString();
      const res = await googleFetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
          start
        )}&timeMax=${encodeURIComponent(end)}&singleEvents=true&orderBy=startTime&maxResults=100`
      );
      if (res?.ok && Array.isArray(res.data?.items)) {
        const mapped: GoogleCalEvent[] = res.data.items.map((ev: any) => ({
          id: ev.id,
          summary: ev.summary || 'Untitled Event',
          startIso: ev.start?.dateTime || ev.start?.date || '',
          endIso: ev.end?.dateTime || ev.end?.date,
          meetLink: ev.hangoutLink || ev.conferenceData?.entryPoints?.find((p: any) => p.entryPointType === 'video')?.uri,
        }));
        setGEvents(mapped);
        localStorage.setItem(G_EVENTS_CACHE_KEY, JSON.stringify(mapped));
      } else {
        setGError(res?.data?.error?.message || res?.error || 'Failed to load Google Calendar events');
      }
    } finally {
      setGLoading(false);
    }
  };

  useEffect(() => {
    void syncGoogleCalendar();
  }, [visibleMonth]);

  const handleConnectGoogle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim()) {
      setGError('Enter your Google OAuth Client ID');
      return;
    }
    try {
      localStorage.setItem(G_CLIENT_KEY, JSON.stringify({ clientId: clientId.trim(), clientSecret: clientSecret.trim() }));
    } catch {}
    setGLoading(true);
    setGError('');
    const res = await oauthConnect({
      provider: 'google',
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim() || undefined,
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: [
        'https://www.googleapis.com/auth/calendar.events',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
    });
    if (res.success) {
      setShowOAuthSetup(false);
      await syncGoogleCalendar();
    } else {
      setGError(res.error || 'Google sign-in failed');
      setGLoading(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasksByDate));
    } catch {
      // Keep task changes available for the current session if storage is unavailable.
    }
  }, [tasksByDate]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const start = new Date(firstDay);
    start.setDate(firstDay.getDate() - firstDay.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(start);
      day.setDate(start.getDate() + index);
      return day;
    });
  }, [visibleMonth]);

  const selectedTasks = tasksByDate[selectedDate] || [];

  const changeMonth = (amount: number) => {
    setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + amount, 1));
    playHapticSound('click');
  };

  const addTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    setNewTaskTitle('');
    playHapticSound('launch');

    if (gConnected) {
      const nextDay = new Date(`${selectedDate}T12:00:00`);
      nextDay.setDate(nextDay.getDate() + 1);
      const res = await googleFetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        'POST',
        {
          summary: title,
          start: { date: selectedDate },
          end: { date: toDateKey(nextDay) },
        }
      );
      if (res?.ok) {
        await syncGoogleCalendar();
        return;
      }
      setGError(res?.data?.error?.message || 'Could not push to Google Calendar (saved locally). Reconnect Google for write access.');
    }

    const task: CalendarTask = {
      id: `calendar-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      completed: false,
    };
    setTasksByDate((current) => ({
      ...current,
      [selectedDate]: [...(current[selectedDate] || []), task],
    }));
  };

  const deleteGoogleEvent = async (eventId: string) => {
    playHapticSound('click');
    const res = await googleFetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
      'DELETE'
    );
    if (res?.ok || res?.status === 204) {
      setGEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        localStorage.setItem(G_EVENTS_CACHE_KEY, JSON.stringify(next));
        return next;
      });
    } else {
      setGError(res?.data?.error?.message || 'Could not delete from Google Calendar. Reconnect Google for write access.');
    }
  };

  const toggleTask = (taskId: string) => {
    setTasksByDate((current) => ({
      ...current,
      [selectedDate]: (current[selectedDate] || []).map((task) =>
        task.id === taskId ? { ...task, completed: !task.completed } : task
      ),
    }));
    playHapticSound('click');
  };

  const deleteTask = (taskId: string) => {
    setTasksByDate((current) => ({
      ...current,
      [selectedDate]: (current[selectedDate] || []).filter((task) => task.id !== taskId),
    }));
    playHapticSound('click');
  };

  const selectedDateLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="font-semibold text-xs">Calendar</span>
        </button>
        <div className="flex items-center gap-1.5">
          {gConnected ? (
            <>
              <button
                type="button"
                onClick={() => void syncGoogleCalendar()}
                title={`Synced: ${gEmail || 'Google Calendar'}`}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 text-[10px] font-semibold cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${gLoading ? 'animate-spin' : ''}`} />
                <span>Synced</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await oauthDisconnect('google');
                  setGConnected(false);
                  setGEvents([]);
                  localStorage.removeItem(G_EVENTS_CACHE_KEY);
                }}
                title="Disconnect Google Calendar"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowOAuthSetup((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[10px] font-semibold cursor-pointer"
            >
              <Link2 className="w-3 h-3" />
              <span>Connect Google</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {showOAuthSetup && !gConnected && (
          <form
            onSubmit={handleConnectGoogle}
            className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-2"
          >
            <div className="text-[11px] font-semibold text-white">
              Google Calendar OAuth (System Browser Loopback)
            </div>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Google OAuth Client ID..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-[11px] text-white outline-none"
            />
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="Client Secret (if required)..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-[11px] text-white outline-none"
            />
            {gError && <div className="text-[10px] text-rose-400">{gError}</div>}
            <button
              type="submit"
              disabled={gLoading}
              className="w-full py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-[11px] cursor-pointer disabled:opacity-50"
            >
              {gLoading ? 'Authorizing in Browser...' : 'Sign in with Google'}
            </button>
          </form>
        )}
        <section className="rounded-2xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] p-2.5">
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="Previous month"
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-[11px] font-semibold text-slate-800 dark:text-zinc-100">
              {visibleMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </h2>
            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1 text-center text-[9px] font-semibold text-slate-400 dark:text-zinc-500">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {calendarDays.map((day) => {
              const key = toDateKey(day);
              const isSelected = key === selectedDate;
              const isToday = key === toDateKey(new Date());
              const hasTasks = (tasksByDate[key] || []).length > 0;
              const hasGoogle = gEvents.some((ev) => eventDateKey(ev.startIso) === key);
              const isCurrentMonth = day.getMonth() === visibleMonth.getMonth();
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => {
                    setSelectedDate(key);
                    playHapticSound('click');
                  }}
                  aria-label={`${day.toLocaleDateString()}, ${(tasksByDate[key] || []).length} tasks`}
                  aria-pressed={isSelected}
                  className={`relative mx-auto flex h-8 w-8 flex-col items-center justify-center rounded-xl text-[10px] font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : isCurrentMonth
                        ? 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                        : 'text-slate-300 dark:text-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800'
                  } ${isToday && !isSelected ? 'ring-1 ring-indigo-500/60' : ''}`}
                >
                  {day.getDate()}
                  {(hasTasks || hasGoogle) && (
                    <span className={`absolute bottom-1 h-1 w-1 rounded-full ${isSelected ? 'bg-white' : hasGoogle ? 'bg-sky-400' : 'bg-indigo-500'}`} />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold text-slate-800 dark:text-zinc-100">{selectedDateLabel}</h2>
            <span className="text-[10px] text-slate-400 dark:text-zinc-500">
              {selectedTasks.length} {selectedTasks.length === 1 ? 'task' : 'tasks'}
            </span>
          </div>

          <form onSubmit={addTask} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(event) => setNewTaskTitle(event.target.value)}
              placeholder="Add a task for this date..."
              aria-label="New task"
              className="flex-1 min-w-0 px-2.5 py-2 text-[11px] rounded-xl bg-slate-100/90 dark:bg-zinc-900 border border-black/[0.05] dark:border-white/[0.07] text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              title="Add task"
              disabled={!newTaskTitle.trim()}
              className="p-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          {gError && gConnected && (
            <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[10px] text-rose-300">
              {gError}
            </div>
          )}

          {gEvents.filter((ev) => eventDateKey(ev.startIso) === selectedDate).length > 0 && (
            <div className="space-y-1.5">
              {gEvents
                .filter((ev) => eventDateKey(ev.startIso) === selectedDate)
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[11px] text-sky-200 truncate">{ev.summary}</div>
                      <div className="text-[9px] font-mono text-sky-400/80">
                        {ev.startIso.includes('T')
                          ? new Date(ev.startIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : 'All day'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {ev.meetLink && (
                        <button
                          type="button"
                          onClick={() => void openExternalLink(ev.meetLink!)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500 text-white text-[9px] font-semibold cursor-pointer"
                        >
                          <Video className="w-3 h-3" />
                          <span>Join</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteGoogleEvent(ev.id)}
                        title="Delete from Google Calendar"
                        className="p-1 rounded-md text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {selectedTasks.length === 0 ? (
            <div className="py-5 text-center text-[10px] text-slate-400 dark:text-zinc-500">
              No tasks for this date yet.
            </div>
          ) : (
            <div className="space-y-1.5">
              {selectedTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.05] dark:border-white/[0.07]"
                >
                  <button
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    aria-label={task.completed ? 'Mark task incomplete' : 'Mark task complete'}
                    className={`h-4 w-4 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                      task.completed ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 dark:border-zinc-600'
                    }`}
                  >
                    {task.completed && <Check className="w-3 h-3" />}
                  </button>
                  <span className={`flex-1 min-w-0 break-words ${task.completed ? 'line-through text-slate-400 dark:text-zinc-500' : 'text-slate-700 dark:text-zinc-200'}`}>
                    {task.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteTask(task.id)}
                    aria-label="Delete task"
                    className="p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default CalendarExtension;
