import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  FilePlus,
  FileText,
  FolderOpen,
  Trash2,
  Zap,
} from 'lucide-react';
import { PDFDocument, degrees } from 'pdf-lib';
import { ExtensionComponentProps } from './types';
import {
  getFilePathFromDrop,
  pdfConvertOffice,
  pickSystemFile,
  playHapticSound,
  readBinaryFile,
  revealInExplorer,
  saveBinaryFile,
} from '../services/electronService';

type PdfMode = 'merge' | 'split' | 'rotate' | 'img2pdf' | 'compress' | 'office';

interface PdfQueueItem {
  id: string;
  path: string;
  name: string;
  ext: string;
  rawBytes?: Uint8Array;
  pageCount?: number;
}

function parsePageRange(input: string, maxPages: number): number[] {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'all' || trimmed === '*') {
    return Array.from({ length: maxPages }, (_, idx) => idx);
  }
  const pages = new Set<number>();
  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(maxPages, parseInt(endStr, 10));
      if (!isNaN(start) && !isNaN(end) && start <= end) {
        for (let p = start; p <= end; p++) {
          pages.add(p - 1);
        }
      }
    } else {
      const num = parseInt(part, 10);
      if (!isNaN(num) && num >= 1 && num <= maxPages) {
        pages.add(num - 1);
      }
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

async function normalizeImageBytesToPng(bytes: Uint8Array): Promise<Uint8Array> {
  const blob = new Blob([bytes as unknown as BlobPart]);
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for PDF embedding.'));
      el.src = url;
    });
    const w = img.naturalWidth || img.width || 800;
    const h = img.naturalHeight || img.height || 600;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) throw new Error('Failed to encode image as PNG.');
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const PdfConverterExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  initialDroppedPayload,
}) => {
  const [mode, setMode] = useState<PdfMode>('merge');
  const [officeDirection, setOfficeDirection] = useState<'pdf2docx' | 'docx2pdf'>('pdf2docx');
  const [items, setItems] = useState<PdfQueueItem[]>([]);
  const [pageRange, setPageRange] = useState('1');
  const [splitEachPage, setSplitEachPage] = useState(false);
  const [rotationAngle, setRotationAngle] = useState<90 | 180 | 270>(90);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    if (initialDroppedPayload?.files && initialDroppedPayload.files.length > 0) {
      const hasImg = initialDroppedPayload.files.some((f) =>
        /\.(png|jpg|jpeg|webp|bmp|gif|avif|svg|tiff|tif)$/i.test(f)
      );
      if (hasImg && mode !== 'img2pdf') {
        setMode('img2pdf');
      }
      void addFilesFromPaths(initialDroppedPayload.files);
    }
  }, [initialDroppedPayload?.timestamp]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 3200);
  };

  const loadItemBytes = async (item: PdfQueueItem): Promise<Uint8Array | null> => {
    if (item.rawBytes) return item.rawBytes;
    return readBinaryFile(item.path);
  };

  const addFilesFromPaths = async (paths: string[], browserFiles?: FileList) => {
    setErrorMsg('');
    const allowedExts =
      mode === 'img2pdf'
        ? new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'avif', 'svg', 'tiff', 'tif'])
        : mode === 'office' && officeDirection === 'docx2pdf'
          ? new Set(['docx', 'doc'])
          : new Set(['pdf']);

    const added: PdfQueueItem[] = [];

    for (let i = 0; i < paths.length; i++) {
      const p = paths[i];
      const name = p.split(/[/\\]/).pop() || p;
      const ext = (name.split('.').pop() || '').toLowerCase();
      if (!allowedExts.has(ext)) continue;

      let rawBytes: Uint8Array | undefined;
      if (browserFiles && browserFiles[i]) {
        try {
          const buf = await browserFiles[i].arrayBuffer();
          rawBytes = new Uint8Array(buf);
        } catch {
          // fallback
        }
      }
      if (!rawBytes) {
        const loaded = await readBinaryFile(p);
        if (loaded) rawBytes = loaded;
      }

      let pageCount: number | undefined;
      if (ext === 'pdf' && rawBytes) {
        try {
          const doc = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
          pageCount = doc.getPageCount();
        } catch {
          // ignore
        }
      }

      added.push({
        id: `${p}-${Date.now()}-${i}`,
        path: p,
        name,
        ext: ext.toUpperCase(),
        rawBytes,
        pageCount,
      });
    }

    if (added.length === 0) {
      setErrorMsg(
        mode === 'img2pdf'
          ? 'Please select image files (PNG, JPG, WebP, BMP, GIF, AVIF, SVG).'
          : 'Please select valid .PDF files.'
      );
      return;
    }

    setItems((prev) =>
      mode === 'split' || mode === 'rotate' ? [added[0]] : [...prev, ...added]
    );
    if (added[0]?.pageCount && (mode === 'split' || mode === 'rotate')) {
      setPageRange(`1-${added[0].pageCount}`);
    }
    playHapticSound('drop');
  };

  const handlePickFiles = async () => {
    const res = await pickSystemFile({
      title:
        mode === 'img2pdf'
          ? 'Select Images for PDF'
          : mode === 'office' && officeDirection === 'docx2pdf'
            ? 'Select Word Document (.docx)'
            : 'Select PDF Documents',
      multiple: mode === 'merge' || mode === 'img2pdf',
      filters:
        mode === 'img2pdf'
          ? [
              {
                name: 'Images',
                extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'avif', 'svg', 'tiff', 'tif'],
              },
            ]
          : mode === 'office' && officeDirection === 'docx2pdf'
            ? [{ name: 'Word Documents', extensions: ['docx', 'doc'] }]
            : [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (!res.canceled && res.filePaths.length > 0) {
      await addFilesFromPaths(res.filePaths);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const paths: string[] = [];
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const f = e.dataTransfer.files[i];
        paths.push(getFilePathFromDrop(f));
      }
      await addFilesFromPaths(paths, e.dataTransfer.files);
    }
  };

  const handleSwitchMode = (nextMode: PdfMode) => {
    const switchingBetweenImgAndPdf =
      (mode === 'img2pdf') !== (nextMode === 'img2pdf');
    setMode(nextMode);
    setErrorMsg('');
    if (switchingBetweenImgAndPdf) {
      setItems([]);
    } else if ((nextMode === 'split' || nextMode === 'rotate') && items.length > 1) {
      setItems([items[0]]);
    }
    setLastSavedPath(null);
    playHapticSound('click');
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setItems((prev) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
    playHapticSound('click');
  };

  const handleRunPdfAction = async () => {
    if (items.length === 0 || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg('');
    setLastSavedPath(null);
    playHapticSound('click');

    try {
      const refPath = items[0].path;
      const baseName = items[0].name.replace(/\.[^/.]+$/, '');

      if (mode === 'merge') {
        const mergedPdf = await PDFDocument.create();
        for (const item of items) {
          const bytes = await loadItemBytes(item);
          if (!bytes) throw new Error(`Could not read ${item.name}`);
          const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
          const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
          copiedPages.forEach((p) => mergedPdf.addPage(p));
        }
        const outBytes = await mergedPdf.save();
        const saved = await saveBinaryFile(`${baseName}_merged.pdf`, outBytes, refPath);
        if (!saved.success) throw new Error(saved.error || 'Failed to save merged PDF.');
        setLastSavedPath(saved.outputPath || null);
        playHapticSound('launch');
        flashStatus(`Merged ${items.length} file(s) into PDF`);
      } else if (mode === 'split') {
        const item = items[0];
        const bytes = await loadItemBytes(item);
        if (!bytes) throw new Error(`Could not read ${item.name}`);
        const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const total = srcDoc.getPageCount();

        if (splitEachPage) {
          let lastOut = '';
          for (let i = 0; i < total; i++) {
            const singlePdf = await PDFDocument.create();
            const [copiedPage] = await singlePdf.copyPages(srcDoc, [i]);
            singlePdf.addPage(copiedPage);
            const outBytes = await singlePdf.save();
            const saved = await saveBinaryFile(
              `${baseName}_page_${i + 1}.pdf`,
              outBytes,
              refPath
            );
            if (saved.outputPath) lastOut = saved.outputPath;
          }
          setLastSavedPath(lastOut || null);
          playHapticSound('launch');
          flashStatus(`Split into ${total} individual page PDFs`);
        } else {
          const indices = parsePageRange(pageRange, total);
          if (indices.length === 0) {
            throw new Error(`Enter a valid page range between 1 and ${total}.`);
          }
          const newPdf = await PDFDocument.create();
          const copied = await newPdf.copyPages(srcDoc, indices);
          copied.forEach((p) => newPdf.addPage(p));
          const outBytes = await newPdf.save();
          const cleanRangeLabel =
            pageRange.replace(/[^0-9,-]/g, '').replace(/,/g, '_') || 'extracted';
          const saved = await saveBinaryFile(
            `${baseName}_pages_${cleanRangeLabel}.pdf`,
            outBytes,
            refPath
          );
          if (!saved.success) throw new Error(saved.error || 'Failed to save split PDF.');
          setLastSavedPath(saved.outputPath || null);
          playHapticSound('launch');
          flashStatus(`Extracted ${indices.length} page(s)`);
        }
      } else if (mode === 'rotate') {
        const item = items[0];
        const bytes = await loadItemBytes(item);
        if (!bytes) throw new Error(`Could not read ${item.name}`);
        const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = pdfDoc.getPages();
        const targetIndices = new Set(parsePageRange(pageRange || 'all', pages.length));
        const indicesToRotate =
          targetIndices.size > 0
            ? targetIndices
            : new Set(pages.map((_, idx) => idx));

        pages.forEach((page, idx) => {
          if (indicesToRotate.has(idx)) {
            const current = page.getRotation().angle;
            page.setRotation(degrees((current + rotationAngle) % 360));
          }
        });
        const outBytes = await pdfDoc.save();
        const saved = await saveBinaryFile(
          `${baseName}_rotated_${rotationAngle}.pdf`,
          outBytes,
          refPath
        );
        if (!saved.success) throw new Error(saved.error || 'Failed to save rotated PDF.');
        setLastSavedPath(saved.outputPath || null);
        playHapticSound('launch');
        flashStatus(`Rotated ${indicesToRotate.size} page(s) ${rotationAngle}°`);
      } else if (mode === 'img2pdf') {
        const pdfDoc = await PDFDocument.create();
        for (const item of items) {
          const bytes = await loadItemBytes(item);
          if (!bytes) throw new Error(`Could not read ${item.name}`);
          const extLower = item.ext.toLowerCase();
          let embedded: any = null;
          if (extLower === 'png') {
            try {
              embedded = await pdfDoc.embedPng(bytes);
            } catch {
              embedded = null;
            }
          } else if (extLower === 'jpg' || extLower === 'jpeg') {
            try {
              embedded = await pdfDoc.embedJpg(bytes);
            } catch {
              embedded = null;
            }
          }
          // Universal fallback via HTML Canvas for WebP, BMP, GIF, AVIF, SVG, or non-standard PNG/JPG
          if (!embedded) {
            const normalizedPng = await normalizeImageBytesToPng(bytes);
            embedded = await pdfDoc.embedPng(normalizedPng);
          }
          const page = pdfDoc.addPage([embedded.width, embedded.height]);
          page.drawImage(embedded, {
            x: 0,
            y: 0,
            width: embedded.width,
            height: embedded.height,
          });
        }
        const outBytes = await pdfDoc.save();
        const saved = await saveBinaryFile(`${baseName}_images.pdf`, outBytes, refPath);
        if (!saved.success) throw new Error(saved.error || 'Failed to save PDF.');
        setLastSavedPath(saved.outputPath || null);
        playHapticSound('launch');
        flashStatus(`Built PDF (${items.length} page${items.length === 1 ? '' : 's'})`);
      } else if (mode === 'compress') {
        const bytes = await loadItemBytes(items[0]);
        if (!bytes) throw new Error('Could not read PDF file.');
        const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const copied = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());
        copied.forEach((p) => outDoc.addPage(p));
        outDoc.setTitle('');
        outDoc.setSubject('');
        outDoc.setKeywords([]);
        outDoc.setProducer('QuickApps PDF');
        outDoc.setCreator('QuickApps');
        const outBytes = await outDoc.save({ useObjectStreams: true, addDefaultPage: false });
        const saved = await saveBinaryFile(`${baseName}_compressed.pdf`, outBytes, refPath);
        if (!saved.success) throw new Error(saved.error || 'Failed to save compressed PDF.');
        const pctSaved = Math.max(0, Math.round(((bytes.byteLength - outBytes.byteLength) / bytes.byteLength) * 100));
        setLastSavedPath(saved.outputPath || null);
        playHapticSound('launch');
        flashStatus(`Compressed PDF (${pctSaved > 0 ? `-${pctSaved}%` : 'optimized'})`);
      } else if (mode === 'office') {
        const res = await pdfConvertOffice(items[0].path, officeDirection);
        if (!res.success) {
          throw new Error(res.error || 'Office conversion failed. Ensure Microsoft Word or LibreOffice is installed.');
        }
        setLastSavedPath(res.outputPath || null);
        playHapticSound('launch');
        flashStatus(
          officeDirection === 'pdf2docx' ? 'Converted PDF → DOCX' : 'Converted DOCX → PDF'
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'PDF operation failed.');
    } finally {
      setIsProcessing(false);
    }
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
          <span className="font-semibold text-xs truncate">PDF Converter</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title={mode === 'img2pdf' ? 'Add images' : 'Add PDF files'}
            onClick={() => void handlePickFiles()}
            className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          {items.length > 0 && (
            <>
              <button
                type="button"
                title="Run PDF action"
                disabled={isProcessing}
                onClick={() => void handleRunPdfAction()}
                className="p-1.5 rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Clear files"
                onClick={() => {
                  setItems([]);
                  setLastSavedPath(null);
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
        onDrop={(e) => void handleDrop(e)}
        className="flex-1 overflow-y-auto p-3.5 space-y-2.5"
      >
        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900/80 border border-black/[0.04] dark:border-white/[0.05]">
          {(
            [
              { id: 'merge', label: 'Merge' },
              { id: 'split', label: 'Split' },
              { id: 'rotate', label: 'Rotate' },
              { id: 'img2pdf', label: 'Img→PDF' },
              { id: 'compress', label: 'Compress' },
              { id: 'office', label: 'Word↔PDF' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSwitchMode(t.id)}
              className={`py-1 px-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                mode === t.id
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {mode === 'office' && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setOfficeDirection('pdf2docx');
                setItems([]);
                playHapticSound('click');
              }}
              className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                officeDirection === 'pdf2docx'
                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              PDF → DOCX
            </button>
            <button
              type="button"
              onClick={() => {
                setOfficeDirection('docx2pdf');
                setItems([]);
                playHapticSound('click');
              }}
              className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                officeDirection === 'docx2pdf'
                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              DOCX → PDF
            </button>
          </div>
        )}

        {/* Dropzone */}
        <div
          onClick={() => void handlePickFiles()}
          title="Drop files or click to select"
          className={`p-2.5 rounded-2xl border-2 border-dashed text-center transition-all cursor-pointer ${
            isDragOver
              ? 'border-orange-500 bg-orange-500/10'
              : 'border-black/10 dark:border-white/15 bg-white/60 dark:bg-zinc-900/60 hover:bg-white/90 dark:hover:bg-zinc-900'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
            {mode === 'img2pdf'
              ? 'Drop or click to add PNG, JPG, WebP, BMP, GIF images'
              : mode === 'merge'
                ? 'Drop or click to add multiple PDF files to merge'
                : mode === 'office' && officeDirection === 'docx2pdf'
                  ? 'Drop or click to select a .DOCX Word document'
                  : mode === 'compress'
                    ? 'Drop or click to select a PDF to compress'
                    : 'Drop or click to select a PDF file'}
          </div>
        </div>

        {/* Mode Specific Options */}
        {mode === 'split' && (
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setSplitEachPage(false)}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  !splitEachPage
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                Extract Range
              </button>
              <button
                type="button"
                onClick={() => setSplitEachPage(true)}
                className={`py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                  splitEachPage
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                Split Every Page
              </button>
            </div>
            {!splitEachPage && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                  Page Range (e.g. 1-3, 5)
                </span>
                <input
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  placeholder="1-3, 5"
                  className="w-28 px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-black/[0.06] dark:border-white/[0.08] focus:outline-none"
                />
              </div>
            )}
          </div>
        )}

        {mode === 'rotate' && (
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                Rotation Angle
              </span>
              <div className="flex items-center gap-1">
                {([90, 180, 270] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => {
                      setRotationAngle(deg);
                      playHapticSound('click');
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      rotationAngle === deg
                        ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
                Pages (or &quot;all&quot;)
              </span>
              <input
                type="text"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                placeholder="all or 1-3"
                className="w-28 px-2 py-1 rounded-lg text-[11px] font-mono font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-black/[0.06] dark:border-white/[0.08] focus:outline-none"
              />
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
            <div className="flex items-center gap-1.5 truncate">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{statusMsg}</span>
            </div>
            {lastSavedPath && (
              <button
                type="button"
                onClick={() => void revealInExplorer(lastSavedPath)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 font-semibold shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3 h-3 shrink-0" />
                <span>Reveal</span>
              </button>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Action Bar */}
        {items.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400">
              Staged ({items.length})
            </span>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleRunPdfAction()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 disabled:opacity-40 cursor-pointer"
            >
              <span>
                {isProcessing
                  ? 'Processing...'
                  : mode === 'merge'
                    ? `Merge (${items.length})`
                    : mode === 'split'
                      ? splitEachPage
                        ? 'Split All Pages'
                        : `Split (${pageRange})`
                      : mode === 'rotate'
                        ? `Rotate ${rotationAngle}°`
                        : `Build PDF (${items.length})`}
              </span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </button>
          </div>
        )}

        {/* Staged Items */}
        {items.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <FileText className="w-6 h-6 mx-auto text-slate-400 dark:text-zinc-600 stroke-[1.5]" />
            <div className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
              No files staged
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="group flex items-center gap-2 p-2 rounded-xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 transition-all"
              >
                <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[11px] text-slate-800 dark:text-zinc-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-zinc-500">
                    {item.pageCount !== undefined
                      ? `${item.pageCount} page${item.pageCount === 1 ? '' : 's'}`
                      : item.ext}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {items.length > 1 && (
                    <>
                      <button
                        type="button"
                        title="Move up"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Move down"
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    title="Remove"
                    onClick={() => {
                      setItems((prev) => prev.filter((x) => x.id !== item.id));
                      playHapticSound('click');
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PdfConverterExtension;
