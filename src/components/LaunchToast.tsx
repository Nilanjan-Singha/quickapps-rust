import React from 'react';
import { LaunchResult } from '../types';
import { CachedLogo } from './CachedLogo';
import { AlertCircle } from 'lucide-react';

interface LaunchToastProps {
  toast: LaunchResult | null;
  onDismiss: () => void;
}

export const LaunchToast: React.FC<LaunchToastProps> = ({ toast }) => {
  if (!toast) return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-4 duration-200 pointer-events-none">
      <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-900/90 dark:bg-[#1a1c22]/95 backdrop-blur-xl border border-white/10 shadow-2xl text-white text-xs max-w-md">
        <div className="flex items-center justify-center w-6 h-6 rounded-lg bg-white/10 text-white shrink-0 overflow-hidden p-1">
          <CachedLogo
            logoUrl={toast.item.logoUrl}
            target={toast.item.target}
            title={toast.item.title}
            icon={toast.item.icon}
            category={toast.item.category}
            imgClassName="w-full h-full object-contain rounded-sm"
            iconClassName="w-3.5 h-3.5 text-white"
          />
        </div>

        <div className="min-w-0 pr-1">
          <div className="font-semibold text-zinc-100 truncate">{toast.item.title}</div>
          <div className="text-[11px] text-zinc-400 truncate">{toast.message}</div>
        </div>

        <div className="flex items-center shrink-0 ml-auto">
          {toast.success ? (
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          )}
        </div>
      </div>
    </div>
  );
};
