import React, { useState, Suspense, lazy } from 'react';
import { ArrowLeft, Maximize2, Minimize2, PenTool, Trash2 } from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { centerFullscreen, playHapticSound } from '../services/electronService';
import '@excalidraw/excalidraw/index.css';

const ExcalidrawCanvas = lazy(() =>
  import('@excalidraw/excalidraw').then((m) => ({ default: m.Excalidraw }))
);

const STORAGE_KEY = 'quickapps_whiteboard_v1';

export const QuickWhiteboardExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
  onExpandToCenter,
}) => {
  const [initialData, setInitialData] = useState<any>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { elements: [], appState: { viewBackgroundColor: '#ffffff' } };
  });
  const [resetKey, setResetKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleChange = (elements: readonly any[], appState: any) => {
    try {
      const payload = {
        elements,
        appState: {
          viewBackgroundColor: appState?.viewBackgroundColor || '#ffffff',
          theme: appState?.theme,
        },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  };

  const handleClear = () => {
    const empty = { elements: [], appState: { viewBackgroundColor: '#ffffff' } };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(empty));
    setInitialData(empty);
    setResetKey((k) => k + 1);
    playHapticSound('click');
  };

  const handleToggleFullscreen = async () => {
    playHapticSound('click');
    const next = await centerFullscreen();
    setIsFullscreen(next);
  };

  if (!isCentered && onExpandToCenter) {
    return (
      <div className="flex flex-col h-full overflow-hidden text-xs select-none">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="font-semibold text-xs truncate">QuickWhiteboard</span>
          </button>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
            <PenTool className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="font-bold text-sm text-slate-800 dark:text-zinc-100">
              QuickWhiteboard
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 max-w-[220px]">
              Opens in a dedicated, distraction-free Center Window with fullscreen support.
            </p>
          </div>
          <button
            type="button"
            onClick={onExpandToCenter}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-xs inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer shadow-sm"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Open Whiteboard</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col w-full h-full overflow-hidden bg-white dark:bg-zinc-950 select-none">
      {/* Minimal Floating Top-Right Toolbar (no QuickApps chrome) */}
      <div className="absolute top-3 right-3 z-50 flex items-center gap-1.5 px-2 py-1.5 rounded-full bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-md">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Whiteboard'}
          className="p-1.5 rounded-full text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleClear}
          title="Clear Canvas"
          className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 w-full relative">
        <Suspense
          fallback={
            <div className="flex items-center justify-center h-full text-xs text-slate-400">
              Loading Whiteboard...
            </div>
          }
        >
          <ExcalidrawCanvas
            key={resetKey}
            initialData={initialData}
            onChange={handleChange}
          />
        </Suspense>
      </div>
    </div>
  );
};

export default QuickWhiteboardExtension;
