import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ScanText,
  Crop,
  Monitor,
  Image as ImageIcon,
  Copy,
  Check,
  ClipboardPaste,
  Trash2,
  Sparkles,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ScreenOcrPostAction } from '../types';
import {
  captureDesktopScreen,
  extractScreenOcr,
  pickSystemFile,
  playHapticSound,
  readBinaryFile,
  runOcrPostAction,
} from '../services/electronService';

const OCR_POST_ACTION_KEY = 'quickapps_screenocr_post_action_v1';
const OCR_HISTORY_KEY = 'quickapps_screenocr_history_v1';

interface OcrHistoryItem {
  id: string;
  text: string;
  lines: string[];
  language: string;
  timestamp: number;
  postAction: ScreenOcrPostAction;
}

export const ScreenOcrExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
}) => {
  // Default After Recognition on Windows is 'copy'
  const [postAction, setPostAction] = useState<ScreenOcrPostAction>(() => {
    try {
      const saved = localStorage.getItem(OCR_POST_ACTION_KEY) as ScreenOcrPostAction | null;
      if (saved === 'copy' || saved === 'paste' || saved === 'copy-paste') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'copy';
  });

  const [extracting, setExtracting] = useState(false);
  const [recognizedText, setRecognizedText] = useState('');
  const [recognizedLines, setRecognizedLines] = useState<string[]>([]);
  const [recognizedLang, setRecognizedLang] = useState('en-US');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  // Interactive Region Selector Overlay state
  const [snipPreviewUrl, setSnipPreviewUrl] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const snipImgRef = useRef<HTMLImageElement | null>(null);

  const [history, setHistory] = useState<OcrHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem(OCR_HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(OCR_POST_ACTION_KEY, postAction);
    } catch {
      // ignore
    }
  }, [postAction]);

  useEffect(() => {
    try {
      localStorage.setItem(OCR_HISTORY_KEY, JSON.stringify(history.slice(0, 25)));
    } catch {
      // ignore
    }
  }, [history]);

  const describePostAction = (action: ScreenOcrPostAction) => {
    if (action === 'copy') return 'Copied to clipboard';
    if (action === 'paste') return 'Pasted into active app';
    return 'Copied & pasted into active app';
  };

  const handleFullScreenOcr = async () => {
    if (extracting) return;
    playHapticSound('launch');
    setExtracting(true);
    setError(null);
    setStatusMessage('Running Windows.Media.Ocr on screen...');

    try {
      const res = await extractScreenOcr({
        mode: 'screen',
        postAction,
      });

      if (!res.success) {
        setError(res.error || 'OCR recognition failed');
        setStatusMessage(null);
      } else {
        const text = (res.text || '').trim();
        setRecognizedText(text);
        setRecognizedLines(res.lines || (text ? text.split(/\r?\n/) : []));
        setRecognizedLang(res.language || 'en-US');

        if (text) {
          setStatusMessage(`${describePostAction(postAction)} (${text.length} chars)`);
          setHistory((prev) => [
            {
              id: `ocr-${Date.now()}`,
              text,
              lines: res.lines || text.split(/\r?\n/),
              language: res.language || 'en-US',
              timestamp: Date.now(),
              postAction,
            },
            ...prev.slice(0, 24),
          ]);
        } else {
          setStatusMessage('No text detected on screen');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'ScreenOCR error');
      setStatusMessage(null);
    } finally {
      setExtracting(false);
    }
  };

  const handleStartRegionCapture = async () => {
    if (extracting) return;
    playHapticSound('click');
    setError(null);
    setStatusMessage('Capturing screen for region selection...');
    const snap = await captureDesktopScreen();
    if (!snap.success || !snap.dataUrl) {
      setError(snap.error || 'Could not capture screen');
      setStatusMessage(null);
      return;
    }
    setDragStart(null);
    setDragCurrent(null);
    setSnipPreviewUrl(snap.dataUrl);
    setStatusMessage('Drag over the image below to select text region');
  };

  const handleConfirmRegionOcr = async () => {
    if (!snipPreviewUrl || extracting) return;
    const imgEl = snipImgRef.current;
    let regionPayload:
      | {
          x: number;
          y: number;
          width: number;
          height: number;
          naturalWidth: number;
          naturalHeight: number;
        }
      | undefined;

    if (dragStart && dragCurrent && imgEl) {
      const rect = imgEl.getBoundingClientRect();
      const x = Math.min(dragStart.x, dragCurrent.x);
      const y = Math.min(dragStart.y, dragCurrent.y);
      const width = Math.abs(dragCurrent.x - dragStart.x);
      const height = Math.abs(dragCurrent.y - dragStart.y);
      if (width > 8 && height > 8) {
        regionPayload = {
          x,
          y,
          width,
          height,
          naturalWidth: rect.width,
          naturalHeight: rect.height,
        };
      }
    }

    const sourceUrl = snipPreviewUrl;
    setSnipPreviewUrl(null);
    setExtracting(true);
    setError(null);
    setStatusMessage('Extracting text via Windows.Media.Ocr...');

    try {
      const res = await extractScreenOcr({
        mode: regionPayload ? 'region' : 'image',
        imageDataUrl: sourceUrl,
        region: regionPayload,
        postAction,
      });

      if (!res.success) {
        setError(res.error || 'Region OCR failed');
        setStatusMessage(null);
      } else {
        const text = (res.text || '').trim();
        setRecognizedText(text);
        setRecognizedLines(res.lines || (text ? text.split(/\r?\n/) : []));
        setRecognizedLang(res.language || 'en-US');
        if (text) {
          setStatusMessage(`${describePostAction(postAction)} (${text.length} chars)`);
          setHistory((prev) => [
            {
              id: `ocr-${Date.now()}`,
              text,
              lines: res.lines || text.split(/\r?\n/),
              language: res.language || 'en-US',
              timestamp: Date.now(),
              postAction,
            },
            ...prev.slice(0, 24),
          ]);
        } else {
          setStatusMessage('No text found in selected region');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Region OCR failed');
    } finally {
      setExtracting(false);
    }
  };

  const handleImageFileOcr = async () => {
    if (extracting) return;
    const picked = await pickSystemFile({
      title: 'Select Image for Windows.Media.Ocr',
      multiple: false,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
    });
    if (picked.canceled || picked.filePaths.length === 0) return;

    setExtracting(true);
    setError(null);
    setStatusMessage('Reading image for Windows.Media.Ocr...');

    try {
      const bytes = await readBinaryFile(picked.filePaths[0]);
      if (!bytes) {
        setError('Could not read selected image file');
        setExtracting(false);
        return;
      }
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'image/png' });
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const res = await extractScreenOcr({
        mode: 'image',
        imageDataUrl: dataUrl,
        postAction,
      });

      if (!res.success) {
        setError(res.error || 'Image OCR failed');
        setStatusMessage(null);
      } else {
        const text = (res.text || '').trim();
        setRecognizedText(text);
        setRecognizedLines(res.lines || (text ? text.split(/\r?\n/) : []));
        setRecognizedLang(res.language || 'en-US');
        setStatusMessage(
          text ? `${describePostAction(postAction)} (${text.length} chars)` : 'No text found in image'
        );
        if (text) {
          setHistory((prev) => [
            {
              id: `ocr-${Date.now()}`,
              text,
              lines: res.lines || text.split(/\r?\n/),
              language: res.language || 'en-US',
              timestamp: Date.now(),
              postAction,
            },
            ...prev.slice(0, 24),
          ]);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Image OCR failed');
    } finally {
      setExtracting(false);
    }
  };

  const selectionRect =
    dragStart && dragCurrent
      ? {
          left: Math.min(dragStart.x, dragCurrent.x),
          top: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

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
          <ScanText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold text-xs truncate">ScreenOCR</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleStartRegionCapture}
            disabled={extracting}
            title="Select Screen Region for OCR"
            className="ed-icon-btn cursor-pointer"
          >
            <Crop className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleFullScreenOcr}
            disabled={extracting}
            title="Extract Full Screen OCR"
            className="ed-icon-btn cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleImageFileOcr}
            disabled={extracting}
            title="Extract Text from Image File"
            className="ed-icon-btn cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>

          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                playHapticSound('click');
              }}
              title="Clear OCR History"
              className="ed-icon-btn hover:!text-[#ff6b6b] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className={`flex-1 overflow-y-auto py-3 space-y-3 ${isCentered ? 'px-5' : 'px-3'}`}>
        {/* After Recognition (Windows) Setting Card */}
        <div className="ed-card p-3 rounded-[18px] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-800 dark:text-white">
              After Recognition (Windows)
            </span>
            <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
              Windows.Media.Ocr
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-black/5 dark:bg-black/50">
            {(
              [
                { id: 'copy', label: 'Copy' },
                { id: 'paste', label: 'Paste' },
                { id: 'copy-paste', label: 'Copy+Paste' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPostAction(opt.id);
                  playHapticSound('click');
                }}
                title={
                  opt.id === 'copy'
                    ? 'Copy recognized text to clipboard (Default)'
                    : opt.id === 'paste'
                      ? 'Paste recognized text directly into the active app'
                      : 'Copy text to clipboard and paste into the active app'
                }
                className={`py-1.5 px-2 rounded-full text-[10px] font-semibold transition-all cursor-pointer truncate ${
                  postAction === opt.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-black shadow-xs'
                    : 'text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Primary Capture Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleStartRegionCapture}
              disabled={extracting}
              className="py-2 px-3 rounded-full bg-slate-900 text-white dark:bg-white dark:text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <Crop className="w-3.5 h-3.5" />
              <span>Region OCR</span>
            </button>
            <button
              type="button"
              onClick={handleFullScreenOcr}
              disabled={extracting}
              className="py-2 px-3 rounded-full bg-slate-200 dark:bg-[#262626] text-slate-900 dark:text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:bg-slate-300 dark:hover:bg-[#333333] active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Screen OCR</span>
            </button>
          </div>
        </div>

        {/* Interactive Region Selector Preview (if active) */}
        {snipPreviewUrl && (
          <div className="ed-card p-2.5 rounded-[18px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-amber-400">
                Drag box over text to recognize
              </span>
              <button
                type="button"
                onClick={() => setSnipPreviewUrl(null)}
                className="p-1 rounded-full hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              className="relative overflow-hidden rounded-xl border border-white/15 cursor-crosshair select-none"
              onMouseDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
                setDragStart(pos);
                setDragCurrent(pos);
              }}
              onMouseMove={(e) => {
                if (!dragStart || e.buttons !== 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                setDragCurrent({
                  x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
                  y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
                });
              }}
            >
              <img
                ref={snipImgRef}
                src={snipPreviewUrl}
                alt="Screen capture"
                className="w-full h-auto block pointer-events-none"
              />
              {selectionRect && selectionRect.width > 4 && selectionRect.height > 4 && (
                <div
                  style={{
                    left: selectionRect.left,
                    top: selectionRect.top,
                    width: selectionRect.width,
                    height: selectionRect.height,
                  }}
                  className="absolute border-2 border-amber-400 bg-amber-400/20 pointer-events-none"
                />
              )}
            </div>

            <button
              type="button"
              onClick={handleConfirmRegionOcr}
              className="w-full py-2 px-3 rounded-full bg-amber-400 text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:bg-amber-300 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {selectionRect && selectionRect.width > 8
                  ? 'Recognize Selected Region'
                  : 'Recognize Full Capture'}
              </span>
            </button>
          </div>
        )}

        {/* Status or Error Banner */}
        {(statusMessage || error) && (
          <div
            className={`px-3 py-2 rounded-[14px] text-[11px] font-medium ${
              error
                ? 'bg-rose-500/15 text-rose-400'
                : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {error || statusMessage}
          </div>
        )}

        {/* Recognized Text Output Card */}
        <div className="ed-card p-3 rounded-[18px] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-white">
                Extracted Text
              </span>
              {recognizedText && (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-white/70">
                  {recognizedLang} • {recognizedLines.length}L
                </span>
              )}
            </div>

            {recognizedText && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Copy Text"
                  onClick={() => {
                    void runOcrPostAction(recognizedText, 'copy');
                    setCopiedFlag(true);
                    playHapticSound('click');
                    setTimeout(() => setCopiedFlag(false), 1200);
                  }}
                  className="p-1.5 rounded-full bg-[#262626] hover:bg-[#333333] text-white/85 cursor-pointer"
                >
                  {copiedFlag ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
                <button
                  type="button"
                  title="Paste into Active App"
                  onClick={() => {
                    void runOcrPostAction(recognizedText, 'paste');
                    playHapticSound('launch');
                    setStatusMessage('Pasted into active app');
                  }}
                  className="p-1.5 rounded-full bg-[#262626] hover:bg-[#333333] text-white/85 cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <textarea
            value={recognizedText}
            onChange={(e) => setRecognizedText(e.target.value)}
            placeholder={
              extracting
                ? 'Extracting text with Windows.Media.Ocr...'
                : 'Recognized text will appear here...'
            }
            rows={isCentered ? 7 : 5}
            className="w-full rounded-[14px] p-2.5 text-xs font-mono bg-black/5 dark:bg-black/45 text-slate-900 dark:text-white/92 placeholder-slate-400 dark:placeholder-white/35 focus:outline-none resize-none select-text"
          />
        </div>

        {/* Recent OCR Extractions */}
        {history.length > 0 && (
          <div className="space-y-1.5">
            <div className="px-1 text-[10px] font-semibold text-slate-500 dark:text-white/48">
              Recent Extractions ({history.length})
            </div>
            {history.slice(0, 10).map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setRecognizedText(item.text);
                  setRecognizedLines(item.lines);
                  setRecognizedLang(item.language);
                  void runOcrPostAction(item.text, postAction);
                  playHapticSound('click');
                  setStatusMessage(describePostAction(postAction));
                }}
                className="ed-card p-2.5 rounded-[14px] cursor-pointer space-y-1.5 group/ocr"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[11px] text-slate-800 dark:text-white/90 line-clamp-2 font-mono flex-1">
                    {item.text}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHistory((prev) => prev.filter((h) => h.id !== item.id));
                      playHapticSound('click');
                    }}
                    title="Delete OCR record"
                    className="p-1 rounded-full text-zinc-500 hover:text-rose-400 hover:bg-white/[0.08] transition-colors shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[9px] text-slate-400 dark:text-white/40 font-mono">
                  <span>{item.lines.length} lines • {item.postAction}</span>
                  <span>
                    {new Date(item.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};


export default ScreenOcrExtension;
