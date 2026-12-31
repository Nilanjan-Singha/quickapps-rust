import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Globe,
  SlidersHorizontal,
  Copy,
  Download,
  FolderOpen,
  Check,
  AlertCircle,
  ArrowRight,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Maximize2,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ScreenshotProviderMode } from '../types';
import {
  captureWebsiteScreenshot,
  DEFAULT_SCREENSHOT_ENV,
  openExternalLink,
  playHapticSound,
  revealInExplorer,
  saveBinaryFile,
} from '../services/electronService';

interface ScreenshotHistoryItem {
  id: string;
  url: string;
  dataUrl: string;
  provider: 'screenshotscout' | 'screenshotbase';
  failover: boolean;
  createdAt: number;
}

interface EnvConfigState {
  providerMode: ScreenshotProviderMode;
  scoutAccessKey: string;
  scoutSecretKey: string;
  baseApiKey: string;
}

const STORAGE_ENV_KEY = 'quickapps_ext_urlscreenshot_env_v1';
const STORAGE_HISTORY_KEY = 'quickapps_ext_urlscreenshot_history_v1';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const UrlScreenshotExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered,
  onExpandToCenter,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [fullPage, setFullPage] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [showEnvConfig, setShowEnvConfig] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zoomItem, setZoomItem] = useState<ScreenshotHistoryItem | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  const [envConfig, setEnvConfig] = useState<EnvConfigState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ENV_KEY);
      if (saved) {
        return {
          providerMode: 'auto',
          ...DEFAULT_SCREENSHOT_ENV,
          ...JSON.parse(saved),
        };
      }
    } catch {
      // ignore
    }
    return {
      providerMode: 'auto',
      ...DEFAULT_SCREENSHOT_ENV,
    };
  });

  const [history, setHistory] = useState<ScreenshotHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ENV_KEY, JSON.stringify(envConfig));
    } catch {
      // ignore
    }
  }, [envConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history.slice(0, 12)));
    } catch {
      // ignore
    }
  }, [history]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setErrorMsg('');
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2600);
  };

  const handleCapture = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanUrl = urlInput.trim();
    if (!cleanUrl || isCapturing) return;

    setIsCapturing(true);
    setErrorMsg('');
    setLastSavedPath(null);
    playHapticSound('click');

    try {
      const res = await captureWebsiteScreenshot({
        url: cleanUrl,
        fullPage,
        provider: envConfig.providerMode,
        scoutAccessKey: envConfig.scoutAccessKey,
        scoutSecretKey: envConfig.scoutSecretKey,
        baseApiKey: envConfig.baseApiKey,
      });

      if (res.success && res.dataUrl) {
        const entry: ScreenshotHistoryItem = {
          id: `shot-${Date.now()}`,
          url: /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`,
          dataUrl: res.dataUrl,
          provider: res.usedProvider || 'screenshotscout',
          failover: Boolean(res.failoverTriggered),
          createdAt: Date.now(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, 12));
        playHapticSound('launch');
        flashStatus('Screenshot captured');
      } else {
        setErrorMsg(res.error || 'Screenshot capture failed');
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleCopyShot = async (item: ScreenshotHistoryItem) => {
    playHapticSound('click');
    try {
      const resp = await fetch(item.dataUrl);
      const blob = await resp.blob();
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      } else {
        await navigator.clipboard.writeText(item.url);
      }
      setCopiedId(item.id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === item.id ? null : curr));
      }, 1500);
    } catch {
      // ignore
    }
  };

  const handleSaveShot = async (item: ScreenshotHistoryItem) => {
    playHapticSound('click');
    const host = item.url.replace(/^https?:\/\//i, '').replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 32);
    const bytes = dataUrlToUint8Array(item.dataUrl);
    const saved = await saveBinaryFile(`urlscreenshot_${host}_${Date.now()}.png`, bytes);
    if (saved.success && saved.outputPath) {
      setLastSavedPath(saved.outputPath);
      flashStatus('Saved PNG to Downloads');
    }
  };

  const handleDeleteShot = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (zoomItem?.id === id) setZoomItem(null);
    playHapticSound('click');
  };

  // Full Center Dock Expand / Zoom View OR Edge Side-Modal Overlay
  if (zoomItem) {
    return (
      <div className="flex flex-col h-full overflow-hidden text-xs select-none bg-slate-50 dark:bg-[#0b0c10]">
        {/* Top Zoom Bar */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111216] shrink-0">
          <button
            type="button"
            onClick={() => {
              setZoomItem(null);
              setZoomLevel(1);
              playHapticSound('click');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-white/10 font-semibold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isCentered ? 'Back to Gallery' : 'Close'}</span>
          </button>

          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 truncate max-w-[260px]">
            {zoomItem.url.replace(/^https?:\/\//i, '')}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              title="Zoom out"
              onClick={() => setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-[10px] font-mono font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
            >
              {Math.round(zoomLevel * 100)}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-white/15 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {!isCentered && onExpandToCenter && (
              <button
                type="button"
                title="Open in Center Dock"
                onClick={onExpandToCenter}
                className="p-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-black cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Zoom Canvas */}
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center custom-scrollbar">
          <img
            src={zoomItem.dataUrl}
            alt={zoomItem.url}
            style={{
              transform: `scale(${zoomLevel})`,
              transformOrigin: 'center center',
            }}
            className="max-w-full max-h-full object-contain rounded-xl shadow-xl border border-slate-200 dark:border-white/10 transition-transform duration-150"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111216] shrink-0">
          <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
            {zoomItem.provider === 'screenshotscout' ? 'ScreenshotScout' : 'ScreenshotBase'}
            {zoomItem.failover ? ' · Failover' : ''}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void openExternalLink(zoomItem.url)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-zinc-200 text-[10px] font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Visit</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShot(zoomItem)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-zinc-200 text-[10px] font-semibold cursor-pointer"
            >
              {copiedId === zoomItem.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedId === zoomItem.id ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveShot(zoomItem)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black text-[10px] font-semibold cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Save PNG</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2.5 py-1 -ml-1 rounded-full text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">URL Screenshot</span>
          {history.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-[9px] font-mono text-slate-600 dark:text-zinc-300">
              {history.length}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="API & Failover Settings"
            onClick={() => {
              setShowEnvConfig((v) => !v);
              playHapticSound('click');
            }}
            className={`p-1.5 rounded-full border transition-colors cursor-pointer ${
              showEnvConfig
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-black dark:border-white'
                : 'bg-slate-100 dark:bg-[#14151a] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          {history.length > 0 && (
            <button
              type="button"
              title="Clear captures"
              onClick={() => {
                setHistory([]);
                setLastSavedPath(null);
                playHapticSound('click');
              }}
              className="p-1.5 rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] text-slate-500 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
        {/* Env / API Configuration Drawer */}
        {showEnvConfig && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">
                Provider Failover Config
              </span>
              <button
                type="button"
                onClick={() => setShowEnvConfig(false)}
                className="text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-black/40">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'scout', label: 'Scout 1st' },
                  { id: 'base', label: 'Base 1st' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setEnvConfig((prev) => ({ ...prev, providerMode: opt.id }));
                    playHapticSound('click');
                  }}
                  className={`py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                    envConfig.providerMode === opt.id
                      ? 'bg-white dark:bg-[#1c1d24] text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className={isCentered ? 'grid grid-cols-3 gap-2' : 'space-y-1.5'}>
              <input
                type="password"
                placeholder="Scout Access Key"
                value={envConfig.scoutAccessKey}
                onChange={(e) => setEnvConfig((prev) => ({ ...prev, scoutAccessKey: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-[10px] font-mono text-slate-900 dark:text-zinc-200 focus:outline-none"
              />
              <input
                type="password"
                placeholder="Scout Secret Key"
                value={envConfig.scoutSecretKey}
                onChange={(e) => setEnvConfig((prev) => ({ ...prev, scoutSecretKey: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-[10px] font-mono text-slate-900 dark:text-zinc-200 focus:outline-none"
              />
              <input
                type="password"
                placeholder="Base API Key"
                value={envConfig.baseApiKey}
                onChange={(e) => setEnvConfig((prev) => ({ ...prev, baseApiKey: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1c1d24] border border-slate-200 dark:border-white/[0.08] text-[10px] font-mono text-slate-900 dark:text-zinc-200 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* URL Capture Input Form */}
        <form onSubmit={handleCapture} className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com"
                className="w-full pl-9 pr-3 py-2 rounded-full bg-slate-100 dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/60"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setFullPage((v) => !v);
                playHapticSound('click');
              }}
              className={`px-3 py-2 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                fullPage
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-slate-100 dark:bg-[#14151a] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300'
              }`}
            >
              {fullPage ? 'Full Page' : 'Viewport'}
            </button>
            <button
              type="submit"
              disabled={!urlInput.trim() || isCapturing}
              className="px-4 py-2 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black font-semibold text-[11px] flex items-center gap-1 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <span>{isCapturing ? 'Snapping...' : 'Snap'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        {statusMsg && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <div className="flex items-center gap-1.5 truncate">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{statusMsg}</span>
            </div>
            {lastSavedPath && (
              <button
                type="button"
                onClick={() => void revealInExplorer(lastSavedPath)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 font-semibold shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3 h-3" />
                <span>Reveal</span>
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{errorMsg}</span>
          </div>
        )}

        {/* Captured Screenshots Grid Gallery */}
        {history.length === 0 ? (
          <div className="py-14 text-center space-y-2 rounded-2xl border border-dashed border-slate-200 dark:border-white/[0.1]">
            <Globe className="w-7 h-7 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Enter any URL above to capture a snapshot
            </div>
            <div className="text-[10px] text-slate-400 dark:text-zinc-500">
              Click any card to expand & zoom
            </div>
          </div>
        ) : (
          <div className={isCentered ? 'grid grid-cols-2 lg:grid-cols-3 gap-3' : 'grid grid-cols-1 gap-2.5'}>
            {history.map((item) => (
              <div
                key={item.id}
                className="group rounded-2xl overflow-hidden bg-white dark:bg-[#14151a] border border-slate-200 dark:border-white/[0.08] hover:border-violet-500/40 shadow-xs transition-all flex flex-col"
              >
                {/* Thumbnail with click-to-zoom */}
                <button
                  type="button"
                  onClick={() => {
                    setZoomItem(item);
                    setZoomLevel(1);
                    playHapticSound('click');
                  }}
                  className="relative aspect-video w-full overflow-hidden bg-slate-100 dark:bg-zinc-900 cursor-zoom-in"
                >
                  <img
                    src={item.dataUrl}
                    alt={item.url}
                    className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/75 text-white text-[10px] font-semibold backdrop-blur-sm">
                      <ZoomIn className="w-3 h-3" />
                      Expand
                    </span>
                  </div>
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[9px] font-mono backdrop-blur-sm">
                    {item.provider === 'screenshotscout' ? 'Scout' : 'Base'}
                  </span>
                </button>

                {/* Card Footer */}
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-[11px] font-medium text-slate-800 dark:text-zinc-200 truncate">
                    {item.url.replace(/^https?:\/\//i, '')}
                  </span>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="Expand & Zoom"
                      onClick={() => {
                        setZoomItem(item);
                        setZoomLevel(1);
                        playHapticSound('click');
                      }}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Copy screenshot"
                      onClick={() => void handleCopyShot(item)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Save PNG"
                      onClick={() => void handleSaveShot(item)}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => handleDeleteShot(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default UrlScreenshotExtension;
