import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Video,
  Square,
  Download,
  RefreshCw,
  Monitor,
  AppWindow,
  Maximize2,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { DesktopCaptureSource } from '../types';
import {
  centerFullscreen,
  listDesktopCaptureSources,
  playHapticSound,
  revealInExplorer,
  saveBinaryFile,
} from '../services/electronService';

interface SavedRecording {
  id: string;
  name: string;
  dataUrl: string;
  durationSec: number;
  createdAt: number;
}

const RECORDINGS_KEY = 'quickapps_recordings_gallery_v1';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ScreenRecorderExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
  onExpandToCenter,
}) => {
  const [sources, setSources] = useState<DesktopCaptureSource[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'screen' | 'window'>('screen');
  const [selectedId, setSelectedId] = useState<string>('');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedBytes, setRecordedBytes] = useState<Uint8Array | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [gallery, setGallery] = useState<SavedRecording[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECORDINGS_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);

  useEffect(() => {
    elapsedRef.current = elapsed;
  }, [elapsed]);

  const loadSources = async () => {
    try {
      const list = await listDesktopCaptureSources();
      setSources(list || []);
      if (list && list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch {
      setErrorMsg('Could not list capture sources.');
    }
  };

  useEffect(() => {
    void loadSources();
    if (isCentered) {
      try {
        const pending =
          sessionStorage.getItem('quickapps_pending_recording_url') ||
          localStorage.getItem('quickapps_pending_recording_url');
        if (pending) {
          setRecordedUrl(pending);
          localStorage.removeItem('quickapps_pending_recording_url');
        }
      } catch {
        // ignore
      }
    }
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isCentered]);

  useEffect(() => {
    if (!isRecording) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [isRecording]);

  const filteredSources = sources.filter((s) =>
    sourceFilter === 'screen' ? s.id.startsWith('screen:') : s.id.startsWith('window:')
  );

  const startRecording = async (overrideId?: string) => {
    const targetId = overrideId || selectedId || filteredSources[0]?.id || sources[0]?.id;
    if (!targetId || isRecording) return;
    setSelectedId(targetId);
    setShowSourcePicker(false);
    setErrorMsg('');
    setSavedPath(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    setRecordedBytes(null);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: targetId,
          },
        } as any,
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType });
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      rec.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        const buf = new Uint8Array(await blob.arrayBuffer());
        setRecordedBytes(buf);
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        try {
          const dataUrl = await new Promise<string>((res) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result || ''));
            r.readAsDataURL(blob);
          });
          if (dataUrl && dataUrl.length < 4_500_000) {
            const entry: SavedRecording = {
              id: `rec-${Date.now()}`,
              name: `Recording ${new Date().toLocaleTimeString()}`,
              dataUrl,
              durationSec: elapsedRef.current,
              createdAt: Date.now(),
            };
            setGallery((prev) => {
              const next = [entry, ...prev].slice(0, 12);
              localStorage.setItem(RECORDINGS_KEY, JSON.stringify(next));
              return next;
            });
          }
        } catch {
          // ignore storage quota
        }
      };

      rec.start(500);
      setElapsed(0);
      setIsRecording(true);
      playHapticSound('launch');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to start screen recording.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
    playHapticSound('click');
  };

  const handleSave = async () => {
    if (!recordedBytes) return;
    const filename = `ScreenRecording_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.webm`;
    const res = await saveBinaryFile(filename, recordedBytes);
    if (res.success && res.outputPath) {
      setSavedPath(res.outputPath);
      playHapticSound('launch');
    } else {
      setErrorMsg(res.error || 'Failed to save recording.');
    }
  };

  /* CENTER STUDIO MODE: Saved Recordings Gallery + Tiny Floating Capture Button */
  if (isCentered) {
    return (
      <div className="relative flex flex-col w-full h-full overflow-hidden bg-black text-white select-none">
        {/* Clean File-Studio Style Header */}
        <div
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
          className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0"
        >
          <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold tracking-tight">ScreenRecorder</span>
            {isRecording && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-300 text-[11px] font-mono font-bold">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                {formatElapsed(elapsed)}
              </span>
            )}
          </div>

          <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex items-center gap-2">
            {recordedUrl && recordedBytes && (
              <button
                type="button"
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/30 text-[11px] font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save .WEBM</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void centerFullscreen()}
              title="Toggle Fullscreen"
              className="p-1.5 rounded-xl bg-white/[0.05] border border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Content: Active Player or Saved Recordings Grid */}
        <div className="flex-1 min-h-0 p-5 overflow-y-auto space-y-4">
          {recordedUrl && (
            <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-semibold text-white">Preview Recording</span>
                <button
                  type="button"
                  onClick={() => setRecordedUrl(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer text-[11px]"
                >
                  Close Preview
                </button>
              </div>
              <video src={recordedUrl} controls className="w-full max-h-[380px] rounded-xl bg-black" />
            </div>
          )}

          {showSourcePicker && (
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Choose Screen or Window to Record</span>
                <button
                  type="button"
                  onClick={() => setShowSourcePicker(false)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {sources.map((src) => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => void startRecording(src.id)}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-left cursor-pointer transition-all"
                  >
                    {src.thumbnailDataUrl && (
                      <img src={src.thumbnailDataUrl} alt={src.name} className="w-full h-24 object-cover rounded-lg mb-1.5 bg-black" />
                    )}
                    <div className="text-[11px] font-medium truncate">{src.name}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Saved Recordings Grid */}
          {gallery.length === 0 && !recordedUrl && !showSourcePicker ? (
            <div className="h-full flex flex-col items-center justify-center py-20 text-center space-y-2 text-zinc-500">
              <Video className="w-10 h-10 opacity-40" />
              <div className="text-sm font-semibold text-zinc-300">No Saved Recordings Yet</div>
              <div className="text-xs">Click the floating capture button in the bottom-right to start recording.</div>
            </div>
          ) : (
            gallery.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Saved Recordings ({gallery.length})
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {gallery.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-2xl bg-white/[0.04] border border-white/[0.08] overflow-hidden flex flex-col"
                    >
                      <video src={rec.dataUrl} controls className="w-full h-40 object-cover bg-black" />
                      <div className="p-2.5 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-semibold truncate text-zinc-200">{rec.name}</div>
                          <div className="text-[10px] font-mono text-zinc-500">{formatElapsed(rec.durationSec)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setGallery((prev) => {
                              const next = prev.filter((x) => x.id !== rec.id);
                              localStorage.setItem(RECORDINGS_KEY, JSON.stringify(next));
                              return next;
                            });
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          )}
        </div>

        {/* Tiny Floating Rounded Capture / Stop Button in Bottom-Right */}
        <button
          type="button"
          onClick={() => {
            if (isRecording) {
              stopRecording();
            } else {
              void loadSources();
              setShowSourcePicker((v) => !v);
            }
          }}
          title={isRecording ? 'Stop Recording' : 'Start New Recording'}
          className={`absolute bottom-5 right-5 z-50 w-12 h-12 rounded-full shadow-xl flex items-center justify-center transition-all cursor-pointer border ${
            isRecording
              ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400/50 animate-pulse'
              : 'bg-white text-black hover:scale-105 border-white/20'
          }`}
        >
          {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Video className="w-5 h-5" />}
        </button>
      </div>
    );
  }

  /* EDGE DOCK MODE */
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
          <span className="font-semibold text-xs truncate">ScreenRecorder</span>
        </button>

        <button
          type="button"
          onClick={() => void loadSources()}
          title="Refresh Screens & Windows"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
          <button
            type="button"
            onClick={() => setSourceFilter('screen')}
            className={`py-1.5 rounded-lg text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              sourceFilter === 'screen'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Monitor className="w-3 h-3" />
            <span>Screen</span>
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('window')}
            className={`py-1.5 rounded-lg text-[10px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              sourceFilter === 'window'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <AppWindow className="w-3 h-3" />
            <span>Window</span>
          </button>
        </div>

        <div className="p-3 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isRecording ? 'bg-rose-500 animate-pulse' : 'bg-slate-300 dark:bg-zinc-700'
              }`}
            />
            <span className="font-mono font-bold text-sm tabular-nums text-slate-800 dark:text-zinc-100">
              {formatElapsed(elapsed)}
            </span>
          </div>

          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-semibold text-[11px] inline-flex items-center gap-1.5 hover:bg-rose-700 cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Record</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {savedPath && (
          <div
            onClick={() => void revealInExplorer(savedPath)}
            className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] cursor-pointer hover:underline"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Saved! Click to reveal in Explorer</span>
          </div>
        )}

        {recordedUrl && (
          <div className="p-2 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <video src={recordedUrl} controls className="w-full rounded-xl max-h-36 bg-black" />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => void handleSave()}
                className="py-1.5 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save .WEBM</span>
              </button>
              {onExpandToCenter && (
                <button
                  type="button"
                  onClick={onExpandToCenter}
                  className="py-1.5 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 font-semibold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>View in Center</span>
                </button>
              )}
            </div>
          </div>
        )}

        {onExpandToCenter && (
          <button
            type="button"
            onClick={onExpandToCenter}
            className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Open Recorder Gallery in Center</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {filteredSources.map((src) => (
            <button
              key={src.id}
              type="button"
              onClick={() => setSelectedId(src.id)}
              className={`p-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                selectedId === src.id
                  ? 'border-slate-900 dark:border-zinc-100 bg-slate-900/5 dark:bg-white/10'
                  : 'border-black/[0.06] dark:border-white/[0.08] bg-white/60 dark:bg-zinc-900/60'
              }`}
            >
              {src.thumbnailDataUrl ? (
                <img
                  src={src.thumbnailDataUrl}
                  alt={src.name}
                  className="w-full h-14 object-cover rounded-lg mb-1 bg-black/10"
                />
              ) : (
                <div className="w-full h-14 rounded-lg bg-slate-200 dark:bg-zinc-800 flex items-center justify-center mb-1">
                  <Monitor className="w-4 h-4 text-slate-400" />
                </div>
              )}
              <div className="text-[10px] font-medium truncate text-slate-800 dark:text-zinc-100">
                {src.name}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ScreenRecorderExtension;
