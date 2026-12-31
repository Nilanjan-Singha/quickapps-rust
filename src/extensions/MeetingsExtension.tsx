import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  RefreshCw,
  Video,
  Clock,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  googleFetch,
  oauthStatus,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

export interface CachedCalendarEvent {
  id: string;
  summary: string;
  startIso: string;
  endIso?: string;
  meetLink?: string;
}

const G_EVENTS_CACHE_KEY = 'quickapps_google_calendar_events_v1';

function extractMeetLink(ev: any): string | undefined {
  if (ev.hangoutLink) return ev.hangoutLink;
  const entry = ev.conferenceData?.entryPoints?.find((p: any) => p.entryPointType === 'video');
  if (entry?.uri) return entry.uri;
  const text = `${ev.location || ''} ${ev.description || ''}`;
  const match = text.match(/https:\/\/(?:meet\.google\.com|[\w.-]*zoom\.us|teams\.microsoft\.com)[^\s<"]+/i);
  return match?.[0];
}

export const MeetingsExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [events, setEvents] = useState<CachedCalendarEvent[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(G_EVENTS_CACHE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);

  const syncMeetings = async () => {
    setLoading(true);
    try {
      const st = await oauthStatus('google');
      setConnected(Boolean(st.connected));
      if (st.connected) {
        const nowIso = new Date().toISOString();
        const res = await googleFetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
            nowIso
          )}&maxResults=15&singleEvents=true&orderBy=startTime`
        );
        if (res?.ok && Array.isArray(res.data?.items)) {
          const mapped: CachedCalendarEvent[] = res.data.items.map((ev: any) => ({
            id: ev.id,
            summary: ev.summary || 'Untitled Meeting',
            startIso: ev.start?.dateTime || ev.start?.date || '',
            endIso: ev.end?.dateTime || ev.end?.date,
            meetLink: extractMeetLink(ev),
          }));
          setEvents(mapped);
          localStorage.setItem(G_EVENTS_CACHE_KEY, JSON.stringify(mapped));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void syncMeetings();
  }, []);

  const now = Date.now();

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="font-semibold text-xs truncate">Meeting & Call Radar</span>
        </button>
        <button
          type="button"
          onClick={() => void syncMeetings()}
          title="Sync upcoming calls"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {!connected && events.length === 0 ? (
          <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-center space-y-2">
            <Video className="w-7 h-7 mx-auto text-sky-400" />
            <div className="text-xs font-semibold text-slate-800 dark:text-white">
              Connect Google Calendar
            </div>
            <p className="text-[10px] text-slate-500 dark:text-zinc-400">
              Authorize Google in the Calendar extension to see upcoming calls & 1-click Join links in the Top Notch.
            </p>
          </div>
        ) : (
          events.map((ev) => {
            const startMs = Date.parse(ev.startIso);
            const minsAway = Number.isFinite(startMs) ? Math.round((startMs - now) / 60000) : null;
            const isSoon = minsAway !== null && minsAway <= 10 && minsAway >= -30;
            return (
              <div
                key={ev.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
                  isSoon
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'bg-slate-100/80 dark:bg-white/[0.04] border-black/[0.05] dark:border-white/[0.08]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                    {ev.summary}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-zinc-400 font-mono">
                    <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                    <span>
                      {ev.startIso
                        ? new Date(ev.startIso).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'All day'}
                    </span>
                    {isSoon && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[9px]">
                        {minsAway! <= 0 ? 'LIVE NOW' : `In ${minsAway}m`}
                      </span>
                    )}
                  </div>
                </div>
                {ev.meetLink ? (
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('launch');
                      void openExternalLink(ev.meetLink!);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] font-semibold shrink-0 cursor-pointer"
                  >
                    <Video className="w-3 h-3" />
                    <span>Join</span>
                  </button>
                ) : (
                  <Calendar className="w-4 h-4 text-zinc-500 shrink-0" />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default MeetingsExtension;
