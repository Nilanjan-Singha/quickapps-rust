import React, { useState } from 'react';
import { X, Copy, Check, Terminal, FolderCheck, Cpu, Sparkles } from 'lucide-react';
import { playHapticSound } from '../services/electronService';

interface ElectronGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ElectronGuideModal: React.FC<ElectronGuideModalProps> = ({ isOpen, onClose }) => {
  const [copiedSection, setCopiedSection] = useState<string | null>(null);

  if (!isOpen) return null;

  const copyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(id);
    playHapticSound('click');
    setTimeout(() => setCopiedSection(null), 1500);
  };

  const devCommand = `npm run electron:dev`;
  const buildCommand = `npm run build && npx electron-builder --dir`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#151619] border border-black/10 dark:border-white/10 shadow-2xl p-5 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-sky-500/10 text-sky-500">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
                Electron Native Architecture & Packaging
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Lightweight background runner with system tray & global hotkeys
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-4 space-y-4 overflow-y-auto pr-1 text-xs">
          {/* Architecture Highlights */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200 mb-1">
                <Cpu className="w-3.5 h-3.5 text-emerald-500" /> &lt;20MB RAM
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-normal">
                Renderer backgrounding and hardware throttling flags minimize memory to single-digit MBs.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200 mb-1">
                <FolderCheck className="w-3.5 h-3.5 text-sky-500" /> Edge Docking
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-normal">
                Transparent borderless window docks to the screen pixel boundary with auto-peek.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200 mb-1">
                <Sparkles className="w-3.5 h-3.5 text-purple-500" /> Removable Web
              </div>
              <p className="text-[10px] text-slate-500 dark:text-zinc-400 leading-normal">
                Web preview components detect Electron dynamically. No web dependencies needed in production.
              </p>
            </div>
          </div>

          {/* Running locally */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-1.5">
              1. Run Electron in Development
            </h3>
            <div className="relative flex items-center justify-between p-3 rounded-xl bg-zinc-950 text-zinc-100 font-mono text-[11px] border border-zinc-800">
              <code>{devCommand}</code>
              <button
                onClick={() => copyText(devCommand, 'dev')}
                className="flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
              >
                {copiedSection === 'dev' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span className="text-[10px]">{copiedSection === 'dev' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Packaging Standalone Executable */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-1.5">
              2. Package Desktop Binary (.dmg, .exe, .AppImage)
            </h3>
            <div className="relative flex items-center justify-between p-3 rounded-xl bg-zinc-950 text-zinc-100 font-mono text-[11px] border border-zinc-800">
              <code>{buildCommand}</code>
              <button
                onClick={() => copyText(buildCommand, 'build')}
                className="flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
              >
                {copiedSection === 'build' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span className="text-[10px]">{copiedSection === 'build' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Electron Main and Preload files breakdown */}
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-zinc-100 mb-1.5">
              3. Electron Files Structure
            </h3>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/60 border border-black/[0.04] dark:border-white/[0.04] space-y-2 text-[11px] font-mono">
              <div className="flex items-start gap-2">
                <span className="text-sky-500 font-bold shrink-0">electron/main.ts</span>
                <span className="text-slate-500 dark:text-zinc-400">
                  Handles BrowserWindow bounds, edge auto-slide, system tray, and globalShortcut registration.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-sky-500 font-bold shrink-0">electron/preload.ts</span>
                <span className="text-slate-500 dark:text-zinc-400">
                  Secure contextBridge exposing openExternal, openPath, and executeApp to React.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-sky-500 font-bold shrink-0">src/services/electronService.ts</span>
                <span className="text-slate-500 dark:text-zinc-400">
                  Seamless bridge between Electron native calls and web fallback handlers.
                </span>
              </div>
            </div>
          </div>

          {/* Removing preview chrome */}
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
            <strong>Removing Web Preview for Final Production:</strong> When compiled into an Electron app, the preview chrome bar and desktop sandbox automatically turn off (<code className="font-mono text-[10px]">isElectronEnv() === true</code>). To disable the preview bar completely in browser too, click <strong>"Hide Preview Chrome"</strong> on the top bar or toggle it in Settings.
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-3 mt-3 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-zinc-100 dark:text-zinc-900 rounded-xl hover:opacity-90 transition-opacity"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
