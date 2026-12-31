import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Camera,
  Crop,
  Search,
  Upload,
  ExternalLink,
  Copy,
  Check,
  FileText,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import {
  captureDesktopScreen,
  searchWithGoogleLens,
  extractScreenOcr,
  runOcrPostAction,
  openExternalLink,
  playHapticSound,
} from '../services/electronService';

export const GoogleLensExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  onExpandToCenter,
  isCentered,
}) => {
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [lensUrl, setLensUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleProcessImage = async (dataUrl: string) => {
    setPreviewImage(dataUrl);
    setAnalyzing(true);
    setErrorMsg(null);
    setOcrText(null);
    playHapticSound('launch');

    try {
      // 1. Trigger Google Lens visual search
      const lensResult = await searchWithGoogleLens(dataUrl);
      if (lensResult.success && lensResult.lensUrl) {
        setLensUrl(lensResult.lensUrl);
      }

      // 2. Also run local fast Windows OCR so user can immediately copy text or translate
      const ocrResult = await extractScreenOcr({
        mode: 'image',
        imageDataUrl: dataUrl,
        postAction: 'copy',
      });
      if (ocrResult.success && ocrResult.text?.trim()) {
        setOcrText(ocrResult.text.trim());
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to search with Google Lens');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCaptureRegion = async () => {
    try {
      const res = await captureDesktopScreen();
      if (res.dataUrl) {
        void handleProcessImage(res.dataUrl);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Region capture was cancelled');
    }
  };

  const handleCaptureFullScreen = async () => {
    try {
      const res = await captureDesktopScreen();
      if (res.dataUrl) {
        void handleProcessImage(res.dataUrl);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Screenshot failed');
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void handleProcessImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void handleProcessImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleFileDrop}
      className="flex flex-col h-full min-h-0 select-none"
    >
      {/* Single-line compact navbar */}
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-1.5 shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button type="button" onClick={onBack} title="Back" className="ed-icon-btn">
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-5 rounded-md bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
            <Camera className="w-3 h-3 text-blue-400" />
          </div>
          <span className="text-xs font-bold tracking-tight truncate text-white">
            Google Lens
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCaptureRegion}
            title="Select Screen Region (Crosshair)"
            className="ed-icon-btn !text-blue-400"
          >
            <Crop className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCaptureFullScreen}
            title="Capture Full Screen"
            className="ed-icon-btn"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload Image File"
            className="ed-icon-btn"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInput}
            className="hidden"
          />
          {onExpandToCenter && (
            <button
              type="button"
              onClick={onExpandToCenter}
              title={isCentered ? 'Return to Edge Dock' : 'Expand to Center Dock'}
              className="ed-icon-btn"
            >
              {isCentered ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 space-y-2.5">
        {/* Quick Capture Action Cards */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleCaptureRegion}
            className="p-3 ed-card flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer hover:border-blue-500/40 transition-all group"
          >
            <div className="w-8 h-8 rounded-full bg-blue-500/15 group-hover:bg-blue-500/25 text-blue-400 flex items-center justify-center transition-colors">
              <Crop className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-white">Select Region</span>
            <span className="text-[9px] text-zinc-400">Crop screen area</span>
          </button>

          <button
            type="button"
            onClick={handleCaptureFullScreen}
            className="p-3 ed-card flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer hover:border-blue-500/40 transition-all group"
          >
            <div className="w-8 h-8 rounded-full bg-purple-500/15 group-hover:bg-purple-500/25 text-purple-400 flex items-center justify-center transition-colors">
              <Camera className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-white">Full Screen</span>
            <span className="text-[9px] text-zinc-400">Snap active monitor</span>
          </button>
        </div>

        {/* Drop zone placeholder when no image is loaded */}
        {!previewImage && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-all ${
              dragOver
                ? 'border-blue-400 bg-blue-500/10'
                : 'border-white/10 hover:border-white/20 bg-white/[0.02]'
            }`}
          >
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-400">
              <Search className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-zinc-200">
              Drop any image or click to upload
            </div>
            <div className="text-[10px] text-zinc-500 max-w-[200px]">
              Visual search for products, landmarks, text translation, or similar images with Google Lens
            </div>
          </div>
        )}

        {/* Preview & Results Card */}
        {previewImage && (
          <div className="ed-card p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-blue-400" />
                Visual Search Target
              </span>
              <button
                type="button"
                onClick={() => {
                  setPreviewImage(null);
                  setLensUrl(null);
                  setOcrText(null);
                }}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative rounded-xl overflow-hidden bg-black/60 border border-white/10 max-h-48 flex items-center justify-center">
              <img
                src={previewImage}
                alt="Captured visual search"
                className="max-h-48 w-auto object-contain"
              />
              {analyzing && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center gap-1 text-white">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                  <span className="text-[10px] font-medium">Analyzing with Google Lens...</span>
                </div>
              )}
            </div>

            {lensUrl && (
              <button
                type="button"
                onClick={() => void openExternalLink(lensUrl)}
                className="w-full py-2 px-3 rounded-full bg-blue-500 text-white hover:bg-blue-600 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-sm"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Results in Google Lens
              </button>
            )}

            {/* Extracted OCR Text Panel */}
            {ocrText && (
              <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-zinc-300 flex items-center gap-1">
                    <FileText className="w-3 h-3 text-emerald-400" />
                    Detected Text
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await runOcrPostAction(ocrText, 'copy');
                      setCopiedOcr(true);
                      setTimeout(() => setCopiedOcr(false), 1500);
                    }}
                    className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    {copiedOcr ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedOcr ? 'Copied' : 'Copy Text'}
                  </button>
                </div>
                <div className="p-2 rounded-xl bg-black/40 border border-white/[0.06] text-[11px] font-mono text-zinc-300 max-h-24 overflow-y-auto custom-scrollbar select-text">
                  {ocrText}
                </div>
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="text-[10px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-2.5 py-1.5">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
};

export default GoogleLensExtension;
