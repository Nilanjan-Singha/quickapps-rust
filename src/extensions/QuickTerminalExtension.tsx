import React, { useEffect } from 'react';
import { ArrowLeft, Terminal, ExternalLink } from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { QuickTerminalWindow } from '../components/QuickTerminalWindow';
import { launchQuickTerminalWindow, playHapticSound } from '../services/electronService';

export const QuickTerminalExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  useEffect(() => {
    // Automatically fire up the dedicated frameless QuickTerminal window when opened
    void launchQuickTerminalWindow();
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-full text-slate-600 dark:text-white/80 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1c] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <Terminal className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          <span className="font-semibold text-xs truncate">QuickTerminal</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              playHapticSound('launch');
              void launchQuickTerminalWindow();
            }}
            title="Pop out standalone QuickTerminal window"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#141414] hover:bg-[#1c1c1c] text-white/85 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3 h-3 text-purple-400" />
            <span>New Window</span>
          </button>
        </div>
      </div>

      {/* Embedded Terminal Mirroring the Standalone Window */}
      <div className={`flex-1 min-h-0 flex flex-col py-2.5 ${isCentered ? 'px-5' : 'px-3'}`}>
        <QuickTerminalWindow embedded />
      </div>
    </div>
  );
};


export default QuickTerminalExtension;
