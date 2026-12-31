import React, { useEffect, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  ArrowLeft,
  FilePlus,
  Trash2,
  FolderOpen,
  Check,
  AlertCircle,
  Image as ImageIcon,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { ImageConvertResultItem, ImageFormat } from '../types';
import {
  convertImagesBatch,
  getFilePathFromDrop,
  pickSystemFile,
  playHapticSound,
  readBinaryFile,
  revealInExplorer,
  saveBinaryFile,
} from '../services/electronService';

interface QueuedImage {
  path: string;
  name: string;
  ext: string;
  rawBytes?: Uint8Array;
  result?: ImageConvertResultItem;
}

const FORMAT_OPTIONS: { id: ImageFormat; label: string }[] = [
  { id: 'webp', label: 'WebP' },
  { id: 'png', label: 'PNG' },
  { id: 'jpeg', label: 'JPG' },
  { id: 'avif', label: 'AVIF' },
  { id: 'tiff', label: 'TIFF' },
];

const WIDTH_PRESETS: { label: string; value: number | null }[] = [
  { label: 'Original', value: null },
  { label: '1920px', value: 1920 },
  { label: '1280px', value: 1280 },
  { label: '800px', value: 800 },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function convertViaCanvasFallback(
  item: QueuedImage,
  format: ImageFormat,
  quality: number,
  targetWidth: number | null
): Promise<ImageConvertResultItem> {
  const bytes = item.rawBytes || (await readBinaryFile(item.path));
  if (!bytes) {
    return {
      sourcePath: item.path,
      name: item.name,
      originalSize: 0,
      convertedSize: 0,
      success: false,
      error: 'Could not read source image.',
    };
  }
  const blob = new Blob([bytes as unknown as BlobPart]);
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image.'));
      el.src = url;
    });
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (targetWidth && targetWidth > 0 && w > targetWidth) {
      h = Math.max(1, Math.round((h * targetWidth) / w));
      w = targetWidth;
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    if (format === 'jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    const mime =
      format === 'png'
        ? 'image/png'
        : format === 'jpeg'
          ? 'image/jpeg'
          : 'image/webp';
    const outBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, Math.min(1, Math.max(0.1, quality / 100)))
    );
    if (!outBlob) throw new Error('Could not encode output image.');
    const outBytes = new Uint8Array(await outBlob.arrayBuffer());
    const extOut = format === 'jpeg' ? 'jpg' : format;
    const stem = item.name.replace(/\.[^/.]+$/, '');
    const defaultName = `${stem}-converted.${extOut}`;
    const saved = await saveBinaryFile(defaultName, outBytes, item.path);
    if (!saved.success) {
      throw new Error(saved.error || 'Could not save converted file.');
    }
    return {
      sourcePath: item.path,
      outputPath: saved.outputPath,
      name: defaultName,
      originalSize: bytes.byteLength,
      convertedSize: outBytes.byteLength,
      success: true,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

type QuickImageMode = 'convert' | 'compress' | 'resize' | 'img2pdf';

const COMPRESS_PRESETS: { id: string; label: string; quality: number; desc: string }[] = [
  { id: 'max', label: 'Max', quality: 45, desc: 'Smallest' },
  { id: 'balanced', label: 'Balanced', quality: 72, desc: 'Optimal' },
  { id: 'light', label: 'Light', quality: 88, desc: 'Crisp' },
];

export const ImageConverterExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered,
  initialDroppedPayload,
}) => {
  const [mode, setMode] = useState<QuickImageMode>('convert');
  const [queue, setQueue] = useState<QueuedImage[]>([]);
  const [format, setFormat] = useState<ImageFormat>('webp');
  const [quality, setQuality] = useState<number>(82);
  const [targetWidth, setTargetWidth] = useState<number | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialDroppedPayload?.files && initialDroppedPayload.files.length > 0) {
      void addFilePaths(initialDroppedPayload.files);
    }
  }, [initialDroppedPayload?.timestamp]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2800);
  };

  const addFilePaths = async (paths: string[], browserFiles?: FileList) => {
    const validExts = new Set([
      'png',
      'jpg',
      'jpeg',
      'webp',
      'avif',
      'tiff',
      'tif',
      'gif',
      'bmp',
      'svg',
      'ico',
    ]);
    const incoming: QueuedImage[] = [];

    for (let i = 0; i < paths.length; i++) {
      const rawPath = paths[i];
      const name = rawPath.split(/[/\\]/).pop() || rawPath;
      const ext = (name.split('.').pop() || '').toLowerCase();
      if (!validExts.has(ext)) continue;

      let rawBytes: Uint8Array | undefined;
      if (browserFiles && browserFiles[i]) {
        try {
          rawBytes = new Uint8Array(await browserFiles[i].arrayBuffer());
        } catch {
          // ignore
        }
      }
      incoming.push({ path: rawPath, name, ext: ext.toUpperCase(), rawBytes });
    }

    if (incoming.length === 0) {
      setErrorMsg('Select PNG, JPG, WebP, AVIF, TIFF, BMP, GIF, SVG, or ICO images.');
      return;
    }

    setErrorMsg('');
    setQueue((prev) => {
      const existing = new Set(prev.map((i) => i.path.toLowerCase()));
      const unique = incoming.filter((i) => !existing.has(i.path.toLowerCase()));
      return [...prev, ...unique];
    });
    playHapticSound('drop');
  };

  const handlePickFiles = async () => {
    const res = await pickSystemFile({
      title: 'Select Images to Convert',
      multiple: true,
      filters: [
        {
          name: 'Images',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'tiff', 'tif', 'gif', 'bmp', 'svg', 'ico'],
        },
      ],
    });
    if (!res.canceled && res.filePaths.length > 0) {
      await addFilePaths(res.filePaths);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const paths: string[] = [];
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const f = e.dataTransfer.files[i];
        const p = getFilePathFromDrop(f);
        if (p) paths.push(p);
      }
      void addFilePaths(paths, e.dataTransfer.files);
    }
  };

  const handleConvertBatch = async () => {
    if (queue.length === 0 || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg('');
    playHapticSound('click');

    try {
      if (mode === 'img2pdf') {
        const pdfDoc = await PDFDocument.create();
        for (const item of queue) {
          const bytes = item.rawBytes || (await readBinaryFile(item.path));
          if (!bytes) continue;
          const extLower = item.ext.toLowerCase();
          let embedded: any = null;
          if (extLower === 'png') {
            try { embedded = await pdfDoc.embedPng(bytes); } catch { embedded = null; }
          } else if (extLower === 'jpg' || extLower === 'jpeg') {
            try { embedded = await pdfDoc.embedJpg(bytes); } catch { embedded = null; }
          }
          if (!embedded) {
            const blob = new Blob([bytes as unknown as BlobPart]);
            const url = URL.createObjectURL(blob);
            try {
              const img = await new Promise<HTMLImageElement>((res, rej) => {
                const el = new Image();
                el.onload = () => res(el);
                el.onerror = rej;
                el.src = url;
              });
              const canvas = document.createElement('canvas');
              canvas.width = img.naturalWidth || img.width;
              canvas.height = img.naturalHeight || img.height;
              const ctx = canvas.getContext('2d');
              ctx?.drawImage(img, 0, 0);
              const pngBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
              if (pngBlob) {
                embedded = await pdfDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
              }
            } finally {
              URL.revokeObjectURL(url);
            }
          }
          if (embedded) {
            const page = pdfDoc.addPage([embedded.width, embedded.height]);
            page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
          }
        }
        const outBytes = await pdfDoc.save();
        const baseName = queue[0].name.replace(/\.[^.]+$/, '') || 'images';
        const saved = await saveBinaryFile(`${baseName}_images.pdf`, outBytes, queue[0].path);
        if (!saved.success) throw new Error(saved.error || 'Failed to save PDF.');
        playHapticSound('launch');
        flashStatus(`Created PDF (${queue.length} page${queue.length === 1 ? '' : 's'})`);
        if (saved.outputPath) void revealInExplorer(saved.outputPath);
        return;
      }

      const results = await convertImagesBatch({
        paths: queue.map((q) => q.path),
        format,
        quality,
        width: targetWidth ?? undefined,
      });

      const bySource = new Map<string, ImageConvertResultItem>();
      results.forEach((r) => bySource.set(r.sourcePath.toLowerCase(), r));

      const updatedQueue: QueuedImage[] = [];
      for (const item of queue) {
        let res =
          bySource.get(item.path.toLowerCase()) ||
          results.find((r) => r.sourcePath === item.path);

        // If native conversion failed (e.g. relative drop path or unsupported header), use Canvas fallback
        if (!res || !res.success) {
          try {
            res = await convertViaCanvasFallback(item, format, quality, targetWidth);
          } catch (fallbackErr: any) {
            res = res || {
              sourcePath: item.path,
              name: item.name,
              originalSize: 0,
              convertedSize: 0,
              success: false,
              error: fallbackErr?.message || 'Conversion failed',
            };
          }
        }
        updatedQueue.push({ ...item, result: res });
      }

      setQueue(updatedQueue);

      const okCount = updatedQueue.filter((q) => q.result?.success).length;
      if (okCount > 0) {
        playHapticSound('launch');
        flashStatus(`Converted ${okCount}/${queue.length} → ${format.toUpperCase()}`);
      } else {
        setErrorMsg(updatedQueue[0]?.result?.error || 'Could not convert selected images.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Image conversion failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const removeQueued = (path: string) => {
    setQueue((prev) => prev.filter((item) => item.path !== path));
    playHapticSound('click');
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Single-Line Icon Navbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0 whitespace-nowrap">
        <button
          type="button"
          onClick={onBack}
          title="Back to Extensions"
          className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-xs truncate">QuickImage</span>
          <span className="text-[10px] text-slate-400 dark:text-zinc-500 font-medium capitalize">
            › {mode} › {format.toUpperCase()}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Add images"
            onClick={() => void handlePickFiles()}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          {queue.length > 0 && (
            <>
              <button
                type="button"
                title={`Convert all to ${format.toUpperCase()}`}
                disabled={isProcessing}
                onClick={() => void handleConvertBatch()}
                className="p-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Clear queue"
                onClick={() => {
                  setQueue([]);
                  setErrorMsg('');
                  playHapticSound('click');
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5"
      >
        {/* QuickImage > Mode Selector */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/90 border border-black/[0.05] dark:border-white/[0.06]">
          {([
            { id: 'convert', label: 'Convert' },
            { id: 'compress', label: 'Compress' },
            { id: 'resize', label: 'Resize' },
            { id: 'img2pdf', label: 'Img→PDF' },
          ] as { id: QuickImageMode; label: string }[]).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                if (m.id === 'compress') {
                  setQuality(72);
                } else if (m.id === 'convert') {
                  setQuality(85);
                }
                playHapticSound('click');
              }}
              className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                mode === m.id
                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Mode-specific > Type Controls */}
        {mode === 'compress' && (
          <div className="grid grid-cols-3 gap-1.5">
            {COMPRESS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setQuality(p.quality);
                  playHapticSound('click');
                }}
                className={`p-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                  Math.abs(quality - p.quality) <= 5
                    ? 'border-slate-900 dark:border-zinc-100 bg-slate-900/5 dark:bg-white/10'
                    : 'border-black/[0.06] dark:border-white/[0.08] bg-white/70 dark:bg-zinc-900/60'
                }`}
              >
                <div className="text-[10px] font-bold text-slate-800 dark:text-zinc-100">{p.label} ({p.quality}%)</div>
                <div className="text-[9px] text-slate-400 dark:text-zinc-500">{p.desc}</div>
              </button>
            ))}
          </div>
        )}

        {/* Target Format Selector */}
        {mode !== 'img2pdf' && (
          <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFormat(opt.id);
                  playHapticSound('click');
                }}
                className={`py-1 px-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                  format === opt.id
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Dropzone */}
        <div
          onClick={() => void handlePickFiles()}
          title="Drop images or click to select"
          className={`p-3 rounded-2xl border-2 border-dashed text-center transition-all cursor-pointer ${
            isDragOver
              ? 'border-cyan-500 bg-cyan-500/10'
              : 'border-black/10 dark:border-white/15 bg-white/60 dark:bg-zinc-900/60 hover:bg-white/90 dark:hover:bg-zinc-900'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
            {mode === 'img2pdf'
              ? 'Drop images here to combine → PDF'
              : `Drop images here to ${mode} → ${format.toUpperCase()}`}
          </div>
          <div className="text-[9px] text-slate-400 dark:text-zinc-500 mt-0.5">
            PNG, JPG, WebP, AVIF, TIFF, BMP, GIF, SVG
          </div>
        </div>

        {/* Resize & Quality Controls */}
        {mode !== 'img2pdf' && (
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-semibold text-slate-500 dark:text-zinc-400">
                {mode === 'compress' ? 'Compression Quality' : 'Quality'}
              </span>
              <span className="font-mono font-bold text-slate-800 dark:text-zinc-200 tabular-nums">
                {quality}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-slate-900 dark:accent-zinc-100 h-1 bg-slate-200 dark:bg-zinc-700 rounded-lg cursor-pointer"
            />

            {(mode === 'resize' || isCentered) && (
              <div className="grid grid-cols-4 gap-1 pt-0.5">
                {WIDTH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTargetWidth(preset.value);
                      playHapticSound('click');
                    }}
                    className={`py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      targetWidth === preset.value
                        ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-slate-100 dark:bg-zinc-800/80 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Batch Action Bar */}
        {queue.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
              Queue ({queue.length})
            </span>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvertBatch()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 cursor-pointer"
            >
              <span>{isProcessing ? 'Converting...' : `Convert All → ${format.toUpperCase()}`}</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          </div>
        )}

        {/* Queued Items */}
        {queue.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <ImageIcon className="w-6 h-6 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              Queue is empty
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            {queue.map((item) => {
              const res = item.result;
              const savedPct =
                res && res.success && res.originalSize > 0
                  ? Math.round((1 - res.convertedSize / res.originalSize) * 100)
                  : null;

              return (
                <div
                  key={item.path}
                  className="group flex items-center gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 transition-all"
                >
                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 shrink-0">
                    {item.ext}
                  </span>

                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-[11px] text-slate-800 dark:text-zinc-100 truncate">
                      {item.name}
                    </div>
                    {res && (
                      <div className="text-[10px] text-slate-400 dark:text-zinc-500 truncate flex items-center gap-1">
                        {res.success ? (
                          <>
                            <span className="font-mono">
                              {formatBytes(res.originalSize)} → {formatBytes(res.convertedSize)}
                            </span>
                            {savedPct !== null && savedPct > 0 && (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                (-{savedPct}%)
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-rose-500 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" /> {res.error}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {res?.success && res.outputPath && (
                      <button
                        type="button"
                        title="Show in Explorer"
                        onClick={() => void revealInExplorer(res.outputPath!)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Remove"
                      onClick={() => removeQueued(item.path)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ImageConverterExtension;
