import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FolderOpen,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  Film,
  FileText,
  Image as ImageIcon,
  Archive,
  Package,
  Music,
  SlidersHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { SpaceHogFileEntry } from '../types';
import {
  downloadsListAll,
  downloadsOrganize,
  playHapticSound,
  pushNotchNotification,
  revealInExplorer,
  scanSpaceHogDirectory,
} from '../services/electronService';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function categoryBadge(cat: string) {
  switch (cat) {
    case 'Watch':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400';
    case 'Videos':
      return 'bg-pink-500/15 text-pink-600 dark:text-pink-400';
    case 'PDFs':
      return 'bg-orange-500/15 text-orange-600 dark:text-orange-400';
    case 'Pictures':
      return 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400';
    case 'Archives':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
    case 'Installers':
      return 'bg-purple-500/15 text-purple-600 dark:text-purple-400';
    case 'Audio':
      return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400';
    default:
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
  }
}

function fileIcon(name: string) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mkv', 'mov', 'avi', 'webm'].includes(ext)) return <Film className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return <ImageIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return <Archive className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (['exe', 'msi', 'msix'].includes(ext)) return <Package className="w-3.5 h-3.5 text-purple-500 shrink-0" />;
  if (['mp3', 'wav', 'flac', 'aac'].includes(ext)) return <Music className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  return <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400 shrink-0" />;
}

interface CustomOrganizeRule {
  id: string;
  ext: string;
  minSizeMB: number;
  nameContains: string;
  targetFolder: string;
}

const RULES_STORAGE_KEY = 'quickapps_downloads_custom_rules_v1';

export const QuickDownloadsExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [files, setFiles] = useState<SpaceHogFileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [customRules, setCustomRules] = useState<CustomOrganizeRule[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RULES_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [ruleExt, setRuleExt] = useState('');
  const [ruleMinMB, setRuleMinMB] = useState('');
  const [ruleName, setRuleName] = useState('');
  const [ruleFolder, setRuleFolder] = useState('');
  const [previewMoves, setPreviewMoves] = useState<
    { name: string; from: string; to: string; category: string; size: number }[] | null
  >(null);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(customRules));
    } catch {}
  }, [customRules]);

  const loadDownloads = useCallback(async () => {
    setLoading(true);
    try {
      const all = await downloadsListAll();
      if (all && all.length > 0) {
        setFiles(all as any);
      } else {
        const res = await scanSpaceHogDirectory('downloads');
        setFiles(res?.files || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDownloads();
  }, [loadDownloads]);

  const handlePreviewOrganize = async () => {
    playHapticSound('click');
    const res = await downloadsOrganize(true);
    setPreviewMoves(res.moves || []);
    if (!res.moves || res.moves.length === 0) {
      setStatusMsg('Downloads folder is already clean!');
      setTimeout(() => setStatusMsg(''), 2500);
    }
  };

  const handleApplyOrganize = async () => {
    playHapticSound('launch');
    const res = await downloadsOrganize(false);
    const count = res.moves?.length || 0;
    setPreviewMoves(null);
    setStatusMsg(`Organized ${count} file${count === 1 ? '' : 's'} into folders`);
    void pushNotchNotification(`Organized ${count} download(s)`, 'QuickDownloads');
    setTimeout(() => setStatusMsg(''), 3000);
    void loadDownloads();
  };

  const visible = files.filter((f) =>
    !search.trim() ? true : f.name.toLowerCase().includes(search.trim().toLowerCase())
  );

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
          <span className="font-semibold text-xs truncate">QuickDownloads</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Custom Organising Rules"
            onClick={() => setShowRules((v) => !v)}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              showRules
                ? 'bg-cyan-500/20 text-cyan-400'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Smart Auto-Organize"
            onClick={() => void handlePreviewOrganize()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold hover:opacity-90 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>Organise</span>
          </button>
          <button
            type="button"
            title="Refresh"
            onClick={() => void loadDownloads()}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {showRules && (
          <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-slate-800 dark:text-zinc-100">
                Custom Organising Rules
              </span>
              <span className="text-[9px] text-slate-400">Format · Min MB · Name → Folder</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <input
                value={ruleExt}
                onChange={(e) => setRuleExt(e.target.value)}
                placeholder="Ext (e.g. pdf)"
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-black/5 dark:border-white/10 text-[10px] outline-none"
              />
              <input
                value={ruleMinMB}
                onChange={(e) => setRuleMinMB(e.target.value)}
                placeholder="Min MB"
                type="number"
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-black/5 dark:border-white/10 text-[10px] outline-none"
              />
              <input
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="Name has..."
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-black/5 dark:border-white/10 text-[10px] outline-none"
              />
              <div className="flex gap-1">
                <input
                  value={ruleFolder}
                  onChange={(e) => setRuleFolder(e.target.value)}
                  placeholder="Folder"
                  className="min-w-0 flex-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-black/5 dark:border-white/10 text-[10px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!ruleFolder.trim()) return;
                    setCustomRules((prev) => [
                      ...prev,
                      {
                        id: `r-${Date.now()}`,
                        ext: ruleExt.trim().replace(/^\./, '').toLowerCase(),
                        minSizeMB: Number(ruleMinMB) || 0,
                        nameContains: ruleName.trim().toLowerCase(),
                        targetFolder: ruleFolder.trim(),
                      },
                    ]);
                    setRuleExt('');
                    setRuleMinMB('');
                    setRuleName('');
                    setRuleFolder('');
                  }}
                  className="px-2 rounded-lg bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
            {customRules.length > 0 && (
              <div className="space-y-1 pt-1">
                {customRules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-black/20 text-[10px]"
                  >
                    <span className="truncate text-zinc-300">
                      {r.ext ? `.${r.ext}` : '*'} {r.minSizeMB > 0 ? `≥${r.minSizeMB}MB` : ''}{' '}
                      {r.nameContains ? `"${r.nameContains}"` : ''} → <strong>{r.targetFolder}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCustomRules((prev) => prev.filter((x) => x.id !== r.id))}
                      className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Dry-Run Organize Preview */}
        {previewMoves && previewMoves.length > 0 && (
          <div className="p-2.5 rounded-2xl bg-white/90 dark:bg-zinc-900/90 border border-slate-900/20 dark:border-white/20 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-slate-800 dark:text-zinc-100">
                Preview ({previewMoves.length} files to move)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMoves(null)}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-[10px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleApplyOrganize()}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px] font-semibold cursor-pointer"
                >
                  Move All
                </button>
              </div>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {previewMoves.map((m) => (
                <div
                  key={m.from}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-zinc-800/70 text-[10px]"
                >
                  <span className="truncate flex-1 text-slate-700 dark:text-zinc-200">{m.name}</span>
                  <span className={`px-1.5 py-0.5 rounded font-semibold text-[9px] shrink-0 ${categoryBadge(m.category)}`}>
                    → {m.category}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Search */}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter downloads..."
          className="w-full px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 text-[11px] outline-none"
        />

        {/* Files List */}
        <div className="space-y-1.5">
          {visible.length === 0 ? (
            <div className="text-center py-8 text-[10px] text-slate-400 dark:text-zinc-500">
              <Download className="w-6 h-6 mx-auto mb-1 opacity-40" />
              {loading ? 'Loading Downloads...' : 'No files found in Downloads'}
            </div>
          ) : (
            visible.slice(0, 60).map((f) => (
              <div
                key={f.path}
                onClick={() => void revealInExplorer(f.path)}
                title={`Click to reveal ${f.path}`}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.05] dark:border-white/[0.07] hover:border-black/20 dark:hover:border-white/20 cursor-pointer transition-all"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {fileIcon(f.name)}
                  <span className="truncate font-medium text-slate-800 dark:text-zinc-100">
                    {f.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                    {formatBytes(f.size)}
                  </span>
                  <FolderOpen className="w-3 h-3 text-slate-400" />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default QuickDownloadsExtension;
