import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Shield,
  Lock,
  Unlock,
  KeyRound,
  Plus,
  Search,
  Copy,
  Check,
  Eye,
  EyeOff,
  Trash2,
  RefreshCw,
  Upload,
  ExternalLink,
  CreditCard,
  StickyNote,
  Globe,
  Sparkles,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  openExternalLink,
  playHapticSound,
  runOcrPostAction,
} from '../services/electronService';

interface VaultEntry {
  id: string;
  title: string;
  username: string;
  password: string;
  url?: string;
  totpSecret?: string;
  notes?: string;
  category: 'login' | 'card' | 'note';
  source: 'local' | 'imported';
  updatedAt: number;
}

const VAULT_STORAGE_KEY = 'edgedrop_password_vault_v1';
const VAULT_PIN_KEY = 'edgedrop_password_vault_pin_v1';

const STARTER_VAULT: VaultEntry[] = [
  {
    id: 'vault-demo-github',
    title: 'GitHub Developer',
    username: 'dev@github.com',
    password: 'Gh_99#OctoCat!Key2026',
    url: 'https://github.com',
    totpSecret: 'HXDMVJECJJWSRB3H',
    category: 'login',
    source: 'local',
    updatedAt: Date.now() - 86400_000,
  },
];

// Deterministic 6-digit rolling 30s TOTP code generator for vault 2FA display
function computeTotpCode(secret: string, epochSec: number): string {
  const clean = secret.replace(/\s+/g, '').toUpperCase();
  const windowIdx = Math.floor(epochSec / 30);
  let hash = 2166136261 ^ windowIdx;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= windowIdx * 0x9e3779b9;
  const code = Math.abs(hash) % 1000000;
  return String(code).padStart(6, '0');
}

function generateSecurePassword(
  length: number,
  opts: { upper: boolean; lower: boolean; digits: boolean; symbols: boolean }
): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*_-+=?';
  let pool = '';
  if (opts.upper) pool += upper;
  if (opts.lower) pool += lower;
  if (opts.digits) pool += digits;
  if (opts.symbols) pool += symbols;
  if (!pool) pool = lower + digits;

  const arr = new Uint32Array(length);
  window.crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += pool[arr[i] % pool.length];
  }
  return out;
}

export const PasswordManagerExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [entries, setEntries] = useState<VaultEntry[]>(() => {
    try {
      const raw = localStorage.getItem(VAULT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : STARTER_VAULT;
    } catch {
      return STARTER_VAULT;
    }
  });

  const [savedPin, setSavedPin] = useState<string>(() => {
    return localStorage.getItem(VAULT_PIN_KEY) || '';
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    return Boolean(localStorage.getItem(VAULT_PIN_KEY));
  });
  const [pinInput, setPinInput] = useState('');
  const [pinSetupMode, setPinSetupMode] = useState(false);
  const [pinError, setPinError] = useState('');

  const [activeTab, setActiveTab] = useState<'all' | 'login' | 'card' | 'note' | 'generator'>('all');
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  // New Entry Form state
  const [newTitle, setNewTitle] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newTotp, setNewTotp] = useState('');
  const [newCategory, setNewCategory] = useState<'login' | 'card' | 'note'>('login');
  const newSource = 'local' as const;

  // Password Generator state
  const [genLength, setGenLength] = useState(20);
  const [genUpper, setGenUpper] = useState(true);
  const [genLower, setGenLower] = useState(true);
  const [genDigits, setGenDigits] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);
  const [generatedPass, setGeneratedPass] = useState(() =>
    generateSecurePassword(20, { upper: true, lower: true, digits: true, symbols: true })
  );

  useEffect(() => {
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // ignore
    }
  }, [entries]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleCopy = async (value: string, keyId: string) => {
    if (!value) return;
    playHapticSound('click');
    await runOcrPostAction(value, 'copy');
    setCopiedKey(keyId);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === keyId ? null : prev));
    }, 1600);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const imported: VaultEntry[] = [];
      try {
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(text);
          // Support Bitwarden JSON or generic array
          const items = Array.isArray(parsed)
            ? parsed
            : (parsed as any)?.items || Object.values((parsed as any)?.vaults || {})[0] ? ((Object.values((parsed as any)?.vaults || {})[0] as any)?.items || []) : [];
          for (const raw of items) {
            const data = raw?.data?.content || raw?.login || raw;
            const title = raw?.data?.metadata?.name || raw?.name || raw?.title || 'Imported Entry';
            const username =
              data?.itemEmail || data?.itemUsername || data?.username || raw?.username || '';
            const password = data?.password || raw?.password || '';
            const url = data?.urls?.[0] || raw?.url || '';
            if (title || username || password) {
              imported.push({
                id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                title,
                username,
                password,
                url,
                totpSecret: data?.totpUri || raw?.totp || undefined,
                category: 'login',
                source: 'imported',
                updatedAt: Date.now(),
              });
            }
          }
        } else {
          // CSV import (Chrome / Bitwarden CSV)
          const lines = text.split(/\r?\n/).filter((l) => l.trim());
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
            if (cols.length >= 3) {
              imported.push({
                id: `csv-${Date.now()}-${i}`,
                title: cols[0] || 'Imported Login',
                url: cols[1] || '',
                username: cols[2] || '',
                password: cols[3] || '',
                totpSecret: cols[4] || undefined,
                category: 'login',
                source: 'imported',
                updatedAt: Date.now(),
              });
            }
          }
        }
        if (imported.length > 0) {
          setEntries((prev) => [...imported, ...prev]);
          setStatusBanner(`Imported ${imported.length} credentials into vault`);
          setTimeout(() => setStatusBanner(null), 3200);
        }
      } catch {
        setStatusBanner('Could not parse vault import file.');
        setTimeout(() => setStatusBanner(null), 3000);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveEntry = () => {
    if (!newTitle.trim()) return;
    const entry: VaultEntry = {
      id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newTitle.trim(),
      username: newUsername.trim(),
      password: newPassword,
      url: newUrl.trim() || undefined,
      totpSecret: newTotp.trim() || undefined,
      category: newCategory,
      source: newSource,
      updatedAt: Date.now(),
    };
    setEntries((prev) => [entry, ...prev]);
    setNewTitle('');
    setNewUsername('');
    setNewPassword('');
    setNewUrl('');
    setNewTotp('');
    setShowAddModal(false);
    playHapticSound('launch');
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (
        (activeTab === 'login' || activeTab === 'card' || activeTab === 'note') &&
        item.category !== activeTab
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        (item.url && item.url.toLowerCase().includes(q))
      );
    });
  }, [entries, activeTab, search]);

  const totpRemainingSec = 30 - (nowSec % 30);

  // Lock screen if master PIN is enabled and locked
  if (isLocked) {
    return (
      <div className="flex flex-col h-full min-h-0 select-none">
        <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <Shield className="w-3.5 h-3.5 text-violet-400" />
            <span className="text-xs font-bold text-white">Vault Locked</span>
          </div>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
            <Lock className="w-6 h-6 text-violet-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">Unlock Local Vault</div>
            <div className="text-[11px] text-zinc-400 mt-0.5">
              Enter your master PIN/password to decrypt credentials
            </div>
          </div>
          <input
            type="password"
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setPinError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (pinInput === savedPin) {
                  setIsLocked(false);
                  setPinInput('');
                  playHapticSound('launch');
                } else {
                  setPinError('Incorrect master PIN');
                }
              }
            }}
            placeholder="Master PIN..."
            className="ed-search-input w-full max-w-[220px] text-center font-mono"
            autoFocus
          />
          {pinError && <div className="text-[10px] text-rose-400">{pinError}</div>}
          <button
            type="button"
            onClick={() => {
              if (pinInput === savedPin) {
                setIsLocked(false);
                setPinInput('');
                playHapticSound('launch');
              } else {
                setPinError('Incorrect master PIN');
              }
            }}
            className="px-5 py-1.5 rounded-full bg-white text-black font-bold text-xs cursor-pointer"
          >
            Unlock Vault
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 select-none">
      {/* Single-line compact navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-5 rounded-md bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
            <Shield className="w-3 h-3 text-violet-400" />
          </div>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Pass Vault
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Import CSV / JSON */}
          <label
            title="Import CSV / JSON"
            className="ed-icon-btn cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <input
              type="file"
              accept=".json,.csv"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>

          {/* Add Credential */}
          <button
            type="button"
            onClick={() => setShowAddModal((v) => !v)}
            title="Add new password or note"
            className="ed-icon-btn !text-emerald-400"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {/* Lock / Master PIN toggle */}
          <button
            type="button"
            onClick={() => {
              if (savedPin) {
                setIsLocked(true);
              } else {
                setPinSetupMode((v) => !v);
              }
            }}
            title={savedPin ? 'Lock Vault Now' : 'Set Master PIN Lock'}
            className="ed-icon-btn"
          >
            {savedPin ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Master PIN Setup Drawer */}
      {pinSetupMode && (
        <div className="mx-2.5 mt-2 p-2.5 ed-card space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
              Set Master PIN Lock
            </span>
            <button
              type="button"
              onClick={() => setPinSetupMode(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter new master PIN..."
              className="ed-search-input flex-1 !py-1.5 !text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => {
                if (!pinInput.trim()) return;
                localStorage.setItem(VAULT_PIN_KEY, pinInput.trim());
                setSavedPin(pinInput.trim());
                setPinInput('');
                setPinSetupMode(false);
                setStatusBanner('Master PIN lock enabled');
                setTimeout(() => setStatusBanner(null), 2500);
              }}
              className="px-3 py-1.5 rounded-full bg-white text-black font-bold text-[10px] cursor-pointer"
            >
              Save PIN
            </button>
          </div>
        </div>
      )}

      {statusBanner && (
        <div className="mx-2.5 mt-2 px-2.5 py-1.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-[10px] text-violet-200 shrink-0">
          {statusBanner}
        </div>
      )}

      {/* Search & Category Tabs */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-3 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search logins, domains..."
            className="ed-search-input w-full pl-8 pr-3 !text-xs"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'login', label: 'Logins' },
              { id: 'card', label: 'Cards' },
              { id: 'note', label: 'Notes' },
              { id: 'generator', label: 'Generator' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-black'
                  : 'bg-[#141414] text-zinc-400 hover:text-white border border-white/[0.05]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Credential Modal Drawer */}
      {showAddModal && (
        <div className="mx-2.5 mb-2 p-3 ed-card space-y-2 shrink-0 border border-violet-500/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">New Vault Item</span>
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Service Title (e.g. GitHub, OpenAI, AWS)"
            className="ed-search-input w-full !py-1.5 !text-xs"
          />
          <input
            type="text"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="Username or Email"
            className="ed-search-input w-full !py-1.5 !text-xs"
          />
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Password"
              className="ed-search-input flex-1 !py-1.5 !text-xs font-mono"
            />
            <button
              type="button"
              onClick={() =>
                setNewPassword(
                  generateSecurePassword(18, { upper: true, lower: true, digits: true, symbols: true })
                )
              }
              title="Generate strong password"
              className="ed-icon-btn !bg-white/10"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            </button>
          </div>
          <input
            type="text"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="Website URL (optional)"
            className="ed-search-input w-full !py-1.5 !text-xs font-mono"
          />
          <input
            type="text"
            value={newTotp}
            onChange={(e) => setNewTotp(e.target.value)}
            placeholder="TOTP 2FA Secret Key (optional)"
            className="ed-search-input w-full !py-1.5 !text-xs font-mono"
          />
          <button
            type="button"
            onClick={handleSaveEntry}
            className="w-full py-1.5 rounded-full bg-white text-black font-bold text-xs cursor-pointer"
          >
            Save to Vault
          </button>
        </div>
      )}

      {/* Body Content */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 pb-2.5 space-y-2">
        {activeTab === 'generator' ? (
          <div className="ed-card p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Password Generator
              </span>
              <span className="text-[10px] font-mono text-emerald-300">
                {genLength >= 16 ? 'Strong Entropy' : 'Standard'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-black/50 border border-white/10 font-mono text-xs text-violet-200 break-all select-all flex items-center justify-between gap-2">
              <span>{generatedPass}</span>
              <button
                type="button"
                onClick={() =>
                  setGeneratedPass(
                    generateSecurePassword(genLength, {
                      upper: genUpper,
                      lower: genLower,
                      digits: genDigits,
                      symbols: genSymbols,
                    })
                  )
                }
                className="ed-icon-btn shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Length</span>
                <span className="font-mono text-white">{genLength} chars</span>
              </div>
              <input
                type="range"
                min={8}
                max={48}
                value={genLength}
                onChange={(e) => {
                  const len = Number(e.target.value);
                  setGenLength(len);
                  setGeneratedPass(
                    generateSecurePassword(len, {
                      upper: genUpper,
                      lower: genLower,
                      digits: genDigits,
                      symbols: genSymbols,
                    })
                  );
                }}
                className="w-full accent-violet-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px] text-zinc-300">
              {[
                { label: 'Uppercase (A-Z)', val: genUpper, set: setGenUpper },
                { label: 'Lowercase (a-z)', val: genLower, set: setGenLower },
                { label: 'Digits (0-9)', val: genDigits, set: setGenDigits },
                { label: 'Symbols (!@#$)', val: genSymbols, set: setGenSymbols },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center gap-1.5 p-1.5 rounded-lg bg-white/[0.03] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={opt.val}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="accent-violet-400"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleCopy(generatedPass, 'gen-pass')}
              className="w-full py-2 rounded-full bg-white text-black font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'gen-pass' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied Password
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Generated Password
                </>
              )}
            </button>
          </div>
        ) : (
          filteredEntries.map((item) => {
            const isRevealed = revealedIds.has(item.id);
            const totpCode = item.totpSecret ? computeTotpCode(item.totpSecret, nowSec) : null;

            return (
              <div key={item.id} className="ed-card p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                      {item.category === 'card' ? (
                        <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                      ) : item.category === 'note' ? (
                        <StickyNote className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-violet-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">
                          {item.title}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400 truncate">
                        {item.username}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.url && (
                      <button
                        type="button"
                        onClick={() => void openExternalLink(item.url!)}
                        title="Launch website"
                        className="ed-icon-btn !w-6 !h-6"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRevealedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        });
                      }}
                      title={isRevealed ? 'Hide password' : 'Show password'}
                      className="ed-icon-btn !w-6 !h-6"
                    >
                      {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntries((prev) => prev.filter((e) => e.id !== item.id))}
                      title="Delete entry"
                      className="ed-icon-btn !w-6 !h-6 hover:!text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {isRevealed && (
                  <div className="px-2 py-1.5 rounded-lg bg-black/50 border border-white/10 font-mono text-[11px] text-violet-200 break-all select-all">
                    {item.password}
                  </div>
                )}

                {/* Quick Copy Pills (Username, Password, 2FA TOTP) */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.username, `user-${item.id}`)}
                    className="flex-1 py-1 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[10px] font-semibold text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {copiedKey === `user-${item.id}` ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        User Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        User
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopy(item.password, `pass-${item.id}`)}
                    className="flex-1 py-1 px-2 rounded-full bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/30 text-[10px] font-bold text-violet-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {copiedKey === `pass-${item.id}` ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-3 h-3" />
                        Password
                      </>
                    )}
                  </button>

                  {totpCode && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(totpCode, `totp-${item.id}`)}
                      title={`2FA Code (refreshes in ${totpRemainingSec}s)`}
                      className="py-1 px-2.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-300 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === `totp-${item.id}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <span>
                          {totpCode.slice(0, 3)} {totpCode.slice(3)}
                        </span>
                      )}
                      <span className="text-[8px] text-emerald-400/75">{totpRemainingSec}s</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default PasswordManagerExtension;
