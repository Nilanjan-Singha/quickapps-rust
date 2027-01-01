import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Mail,
  UserPlus,
  RotateCcw,
  ExternalLink,
  KeyRound,
  Check,
  X,
  Inbox,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ProviderLogo } from '../components/ProviderLogo';
import { GmailAccountSession, GmailMessageItem, MailProvider } from '../types';
import {
  connectGmailAccount,
  disconnectGmailAccount,
  fetchGmailPrimaryMails,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

const STORAGE_ACCOUNTS_KEY = 'quickapps_ext_gmail_accounts_v1';
const STORAGE_ACTIVE_ID_KEY = 'quickapps_ext_gmail_active_v1';
const STORAGE_LAST_SYNC_KEY = 'quickapps_ext_mail_last_sync_v1';
const AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours routine sync

function formatRelativeTime(isoOrDate: string): string {
  const ms = Date.parse(isoOrDate);
  if (isNaN(ms)) return isoOrDate.slice(0, 10);
  const diffMin = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d`;
}

export const MailExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [accounts, setAccounts] = useState<GmailAccountSession[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((a) => a && typeof a.email === 'string' && !a.error && a.ok !== false);
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [activeAccountId, setActiveAccountId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_ACTIVE_ID_KEY) || '';
    } catch {
      return '';
    }
  });

  const [selectedMail, setSelectedMail] = useState<GmailMessageItem | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<MailProvider | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showTokenDrawer, setShowTokenDrawer] = useState(false);
  const [oauthProvider, setOauthProvider] = useState<MailProvider>('google');
  const [oauthEmailInput, setOauthEmailInput] = useState('');
  const [oauthTokenInput, setOauthTokenInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LAST_SYNC_KEY);
      return saved ? parseInt(saved, 10) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(accounts));
      if (accounts.length > 0) {
        void window.electronAPI?.setStore?.(STORAGE_ACCOUNTS_KEY, accounts);
      }
    } catch {
      // ignore
    }
  }, [accounts]);

  useEffect(() => {
    if (accounts.length === 0 && window.electronAPI?.getStore) {
      void window.electronAPI.getStore(STORAGE_ACCOUNTS_KEY).then((saved: any) => {
        if (Array.isArray(saved)) {
          const valid = saved.filter((a) => a && typeof a.email === 'string' && !a.error && a.ok !== false);
          if (valid.length > 0) {
            setAccounts((prev) => (prev.length === 0 ? valid : prev));
          }
        }
      });
    }
  }, []);

  useEffect(() => {
    try {
      if (activeAccountId) {
        localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activeAccountId);
      }
    } catch {
      // ignore
    }
  }, [activeAccountId]);

  const activeAccount = useMemo(() => {
    if (accounts.length === 0) return null;
    return accounts.find((a) => a.id === activeAccountId) || accounts[0];
  }, [accounts, activeAccountId]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2400);
  };

  const upsertAccount = (sessionData: GmailAccountSession) => {
    setAccounts((prev) => {
      const existingIdx = prev.findIndex(
        (a) =>
          a.id === sessionData.id ||
          (!sessionData.email.startsWith('connected@') &&
            a.email.toLowerCase() === sessionData.email.toLowerCase() &&
            (a.provider || 'google') === (sessionData.provider || 'google'))
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        const merged = new Map<string, GmailMessageItem>();
        for (const message of next[existingIdx].messages || []) merged.set(message.id, message);
        for (const message of sessionData.messages || []) merged.set(message.id, message);
        const messages = Array.from(merged.values()).sort((a, b) =>
          Date.parse(b.issuedAt || '') - Date.parse(a.issuedAt || '')
        );
        next[existingIdx] = {
          ...next[existingIdx],
          ...sessionData,
          accessToken: sessionData.accessToken || next[existingIdx].accessToken,
          refreshToken: sessionData.refreshToken || next[existingIdx].refreshToken,
          messages,
          unreadCount: messages.filter((message) => message.unread).length,
        };
        return next;
      }
      return [...prev, sessionData];
    });
    setActiveAccountId(sessionData.id);
  };

  const handleSignIn = async (provider: MailProvider) => {
    if (connectingProvider) return;
    setConnectingProvider(provider);
    playHapticSound('click');

    try {
      const partition = `persist:quickapps-${provider === 'microsoft' ? 'outlook' : 'gmail'}-${Date.now()}`;
      const connected: any = await connectGmailAccount(partition, provider);
      if (connected && !connected.error && typeof connected.email === 'string') {
        upsertAccount({ ...connected, provider });
        playHapticSound('launch');
        flashStatus(`Connected ${connected.email}`);
      } else {
        setOauthProvider(provider);
        setShowTokenDrawer(true);
        if (connected?.error) flashStatus(connected.error);
      }
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleConnectOAuthToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = oauthTokenInput.trim();
    const email =
      oauthEmailInput.trim() ||
      (oauthProvider === 'microsoft' ? 'user@outlook.com' : 'user@gmail.com');
    if (!token) return;

    setIsSyncing(true);
    playHapticSound('click');
    try {
      const partition = `persist:quickapps-${oauthProvider}-oauth-${Date.now()}`;
      const synced: any = await fetchGmailPrimaryMails({
        partition,
        provider: oauthProvider,
        accessToken: token,
        email,
        name: email.split('@')[0],
      });
      if (synced && !synced.error && typeof synced.email === 'string') {
        upsertAccount({ ...synced, provider: oauthProvider });
        setShowTokenDrawer(false);
        setOauthTokenInput('');
        setOauthEmailInput('');
        playHapticSound('launch');
        flashStatus(`Connected ${synced.email}`);
      } else {
        flashStatus(synced?.error || 'Could not sync inbox. Check token & Gmail scope.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRefreshActive = async () => {
    if (!activeAccount || isSyncing) return;
    setIsSyncing(true);
    playHapticSound('click');
    try {
      const provider =
        activeAccount.provider ||
        (activeAccount.partition.includes('-outlook-') ? 'microsoft' : 'google');
      const updated = await fetchGmailPrimaryMails({
        partition: activeAccount.partition,
        provider,
        accessToken: activeAccount.accessToken,
        refreshToken: activeAccount.refreshToken,
        email: activeAccount.email,
        name: activeAccount.name,
      });
      if (updated) {
        upsertAccount({ ...updated, provider });
        const now = Date.now();
        setLastSyncAt(now);
        try {
          localStorage.setItem(STORAGE_LAST_SYNC_KEY, String(now));
        } catch {}
        flashStatus('Synced inbox (6h routine)');
      } else {
        flashStatus('Offline • Showing cached mail');
      }
    } catch {
      flashStatus('Offline • Showing cached mail');
    } finally {
      setIsSyncing(false);
    }
  };

  // 6-hour routine auto sync
  useEffect(() => {
    if (accounts.length === 0) return;

    const checkAndRoutineSync = () => {
      const now = Date.now();
      const last = lastSyncAt;
      if (!last || now - last >= AUTO_SYNC_INTERVAL_MS) {
        if (!isSyncing && activeAccount) {
          void handleRefreshActive();
        }
      }
    };

    // Run on initial load/mount if 6h have elapsed
    checkAndRoutineSync();

    // Check every 3 minutes whether 6 hours routine window has passed
    const timer = setInterval(checkAndRoutineSync, 3 * 60 * 1000);
    return () => clearInterval(timer);
  }, [accounts.length, lastSyncAt, isSyncing, activeAccount]);

  useEffect(() => {
    const onOnline = () => {
      if (activeAccount && !isSyncing) {
        void handleRefreshActive();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [activeAccount, isSyncing]);

  const handleRemoveAccount = async (acc: GmailAccountSession, e: React.MouseEvent) => {
    e.stopPropagation();
    playHapticSound('click');
    await disconnectGmailAccount(acc.partition);
    setAccounts((prev) => {
      const remaining = prev.filter((item) => item.id !== acc.id);
      if (activeAccountId === acc.id) {
        setActiveAccountId(remaining[0]?.id || '');
      }
      return remaining;
    });
    setSelectedMail(null);
  };

  const isActiveMicrosoft =
    activeAccount?.provider === 'microsoft' ||
    activeAccount?.partition.includes('-outlook-');

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={() => {
            if (selectedMail) {
              setSelectedMail(null);
              playHapticSound('click');
            } else {
              onBack();
            }
          }}
          title={selectedMail ? 'Back to Mail' : 'Back to Extensions'}
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">
            {selectedMail ? 'Message' : 'Mail'}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {activeAccount && (
            <>
              <span
                title={`Routine 6h auto-sync active.${lastSyncAt ? ` Last synced ${formatRelativeTime(new Date(lastSyncAt).toISOString())} ago.` : ''}`}
                className="px-2 py-0.5 rounded-full text-[9px] font-mono font-medium bg-black/[0.05] dark:bg-white/[0.07] text-slate-500 dark:text-zinc-400"
              >
                6h sync
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums">
                {activeAccount.messages.length}
              </span>
            </>
          )}
          <button
            type="button"
            title="Connect Google Gmail"
            onClick={() => void handleSignIn('google')}
            disabled={Boolean(connectingProvider)}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="google" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Connect Microsoft Mail (Outlook)"
            onClick={() => void handleSignIn('microsoft')}
            disabled={Boolean(connectingProvider)}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ProviderLogo provider="microsoft" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="OAuth Token / API Key"
            onClick={() => {
              setShowTokenDrawer((v) => !v);
              playHapticSound('click');
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showTokenDrawer
                ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          {activeAccount && (
            <button
              type="button"
              title="Sync Mail"
              onClick={handleRefreshActive}
              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {/* Multi-Account Switcher Bar */}
        {accounts.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {accounts.map((acc) => {
              const isActive = activeAccount?.id === acc.id;
              const isMs =
                acc.provider === 'microsoft' || acc.partition.includes('-outlook-');
              return (
                <div
                  key={acc.id}
                  onClick={() => {
                    setActiveAccountId(acc.id);
                    setSelectedMail(null);
                    playHapticSound('click');
                  }}
                  className={`group flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg text-[10px] font-semibold shrink-0 transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-xs'
                      : 'bg-slate-100 dark:bg-zinc-900/80 text-slate-600 dark:text-zinc-400 border-black/[0.04] dark:border-white/[0.05] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-bold uppercase ${
                      isMs
                        ? 'bg-sky-500/20 text-sky-400'
                        : 'bg-red-500/20 text-red-400'
                    }`}
                  >
                    <ProviderLogo provider={isMs ? 'microsoft' : 'google'} className="w-3 h-3" />
                  </span>
                  <span className="truncate max-w-[110px]">{acc.email}</span>
                  <button
                    type="button"
                    title="Disconnect account"
                    onClick={(e) => void handleRemoveAccount(acc, e)}
                    className="opacity-60 hover:opacity-100 p-0.5 rounded hover:text-rose-400 transition-opacity cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => void handleSignIn('google')}
              title="Add Gmail account"
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-slate-100 dark:bg-zinc-900/80 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1"><ProviderLogo provider="google" className="w-3 h-3" /> Gmail</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignIn('microsoft')}
              title="Add Microsoft Outlook account"
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-slate-100 dark:bg-zinc-900/80 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1"><ProviderLogo provider="microsoft" className="w-3 h-3" /> Outlook</span>
            </button>
          </div>
        )}

        {/* OAuth Token Config Drawer */}
        {showTokenDrawer && (
          <form
            onSubmit={handleConnectOAuthToken}
            className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-600 dark:text-zinc-300">
                OAuth Bearer Token (Optional)
              </span>
              <button
                type="button"
                onClick={() => setShowTokenDrawer(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(['google', 'microsoft'] as MailProvider[]).map((prov) => (
                <button
                  key={prov}
                  type="button"
                  onClick={() => setOauthProvider(prov)}
                  className={`py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                    oauthProvider === prov
                      ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  {prov === 'google' ? 'Google Gmail' : 'Microsoft Mail'}
                </button>
              ))}
            </div>
            <input
              type="email"
              value={oauthEmailInput}
              onChange={(e) => setOauthEmailInput(e.target.value)}
              placeholder={
                oauthProvider === 'google'
                  ? 'Email (e.g. name@gmail.com)'
                  : 'Email (e.g. name@outlook.com)'
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[11px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <input
              type="password"
              value={oauthTokenInput}
              onChange={(e) => setOauthTokenInput(e.target.value)}
              placeholder={
                oauthProvider === 'google'
                  ? 'Google OAuth Access Token (ya29...)'
                  : 'Microsoft Graph Access Token (EwB...)'
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[11px] font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!oauthTokenInput.trim() || isSyncing}
              className="w-full py-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              {isSyncing ? 'Connecting...' : 'Sync Inbox via OAuth'}
            </button>
          </form>
        )}

        {statusMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Empty State: No Connected Mail Accounts */}
        {!activeAccount ? (
          <div className="py-7 px-3 text-center space-y-3 rounded-2xl border border-dashed border-black/10 dark:border-white/15 bg-white/50 dark:bg-zinc-900/40">
            <div className="w-9 h-9 rounded-2xl bg-slate-100 dark:bg-zinc-800 flex items-center justify-center mx-auto">
              <Mail className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                Connect Google or Microsoft Mail
              </div>
              <div className="text-[10px] text-slate-400 dark:text-zinc-500">
                Sign in to view your inbox and switch accounts
              </div>
            </div>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => void handleSignIn('google')}
                disabled={Boolean(connectingProvider)}
                className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {connectingProvider === 'google'
                  ? 'Waiting for Google Sign-In...'
                  : 'Sign in with Google (Gmail)'}
              </button>
              <button
                type="button"
                onClick={() => void handleSignIn('microsoft')}
                disabled={Boolean(connectingProvider)}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 text-slate-800 dark:bg-zinc-800 dark:text-zinc-100 border border-black/[0.06] dark:border-white/[0.08] font-semibold text-[11px] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {connectingProvider === 'microsoft'
                  ? 'Waiting for Microsoft Sign-In...'
                  : 'Sign in with Microsoft (Outlook)'}
              </button>
            </div>
          </div>
        ) : selectedMail ? (
          /* Inline Message Detail View */
          <div className="p-3 rounded-2xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-3">
            <div className="space-y-1 border-b border-black/[0.06] dark:border-white/[0.08] pb-2.5">
              <div className="font-bold text-xs text-slate-900 dark:text-white leading-snug">
                {selectedMail.title}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-400">
                <span className="font-semibold text-slate-700 dark:text-zinc-200 truncate">
                  {selectedMail.senderName}
                  {selectedMail.senderEmail ? ` <${selectedMail.senderEmail}>` : ''}
                </span>
                <span className="font-mono shrink-0 ml-2">
                  {formatRelativeTime(selectedMail.issuedAt)}
                </span>
              </div>
            </div>

            <div className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-300 whitespace-pre-wrap break-words">
              {selectedMail.summary || 'No text snippet available for this message.'}
            </div>

            <button
              type="button"
              onClick={() => {
                playHapticSound('launch');
                void openExternalLink(selectedMail.link);
              }}
              className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>
                {isActiveMicrosoft ? 'Open Thread in Outlook' : 'Open Thread in Gmail'}
              </span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : activeAccount.messages.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <Inbox className="w-6 h-6 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              Your inbox is clear
            </div>
            <button
              type="button"
              onClick={() =>
                void openExternalLink(
                  isActiveMicrosoft
                    ? 'https://outlook.live.com/mail/0/inbox'
                    : `https://mail.google.com/mail/u/${encodeURIComponent(activeAccount.email)}/#inbox`
                )
              }
              className="text-[10px] font-semibold text-slate-600 dark:text-zinc-300 underline cursor-pointer"
            >
              {isActiveMicrosoft ? 'Open Outlook in browser' : 'Open Gmail in browser'}
            </button>
          </div>
        ) : (
          /* Mail Message List */
          <div className="space-y-1.5">
            {activeAccount.messages.map((mail) => (
              <div
                key={mail.id}
                onClick={() => {
                  setSelectedMail(mail);
                  playHapticSound('click');
                }}
                className="group p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 transition-all cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {mail.unread && (
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                    )}
                    <span className="font-semibold text-[11px] text-slate-900 dark:text-white truncate">
                      {mail.senderName}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 shrink-0">
                    {formatRelativeTime(mail.issuedAt)}
                  </span>
                </div>

                <div className="font-medium text-[11px] text-slate-700 dark:text-zinc-200 truncate">
                  {mail.title}
                </div>

                {mail.summary && (
                  <div className="text-[10px] text-slate-400 dark:text-zinc-500 line-clamp-1">
                    {mail.summary}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MailExtension;
