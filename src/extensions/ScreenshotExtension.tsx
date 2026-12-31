import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Monitor,
  AppWindow,
  FolderOpen,
  MousePointer,
  Square,
  Circle,
  Minus,
  MoveUpRight,
  Pen,
  Type,
  MessageSquare,
  Hash,
  ImagePlus,
  Smile,
  MousePointerClick,
  Highlighter,
  Eraser,
  Droplets,
  Grid,
  ZoomIn,
  Sun,
  Crop,
  Scissors,
  Frame,
  Sparkles,
  Undo2,
  Redo2,
  Trash2,
  Copy,
  Download,
  Check,
  Maximize2,
  X,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { DesktopCaptureSource } from '../types';
import {
  captureDesktopScreen,
  centerFullscreen,
  listDesktopCaptureSources,
  playHapticSound,
  revealInExplorer,
  saveBinaryFile,
} from '../services/electronService';

type ShareXTool =
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'freehand'
  | 'text'
  | 'speech'
  | 'step'
  | 'image'
  | 'emoji'
  | 'cursor'
  | 'highlight'
  | 'smarteraser'
  | 'blur'
  | 'pixelate'
  | 'magnify'
  | 'spotlight'
  | 'crop'
  | 'cutout';

type StudioBgPreset = 'none' | 'obsidian' | 'ocean' | 'sunset' | 'light';

interface ImageEffectsState {
  watermarkEnabled: boolean;
  watermarkText: string;
  borderEnabled: boolean;
  shadowEnabled: boolean;
  grayscale: boolean;
  invert: boolean;
}

interface AnnotationItem {
  id: string;
  tool: ShareXTool;
  x: number;
  y: number;
  w: number;
  h: number;
  points?: Array<{ x: number; y: number }>;
  color: string;
  strokeWidth: number;
  text?: string;
  stepNumber?: number;
  emoji?: string;
  sampledColor?: string;
  imageElement?: HTMLImageElement;
}

const COLOR_SWATCHES = [
  '#EF4444', // Red
  '#F59E0B', // Amber
  '#10B981', // Emerald
  '#3B82F6', // Blue
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#FFFFFF', // White
  '#0F172A', // Slate Dark
];

const EMOJI_PRESETS = ['🔥', '✅', '❌', '⚠️', '👀', '💡', '🎯', '🚀'];

const BG_PRESETS: Array<{ id: StudioBgPreset; label: string; css: string }> = [
  { id: 'none', label: 'None', css: 'transparent' },
  { id: 'obsidian', label: 'Obsidian', css: 'linear-gradient(135deg, #090D16 0%, #1E293B 100%)' },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(135deg, #0EA5E9 0%, #6366F1 100%)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg, #F97316 0%, #EC4899 100%)' },
  { id: 'light', label: 'Studio White', css: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)' },
];

function createStarterCanvasDataUrl(): string {
  const c = document.createElement('canvas');
  c.width = 960;
  c.height = 540;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 960, 540);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 540);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 960; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 540);
      ctx.stroke();
    }
    for (let y = 0; y < 540; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(960, y);
      ctx.stroke();
    }

    // Mock window card inside starter canvas so tools like Blur, Pixelate, Smart Eraser, Magnify can be tested immediately
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.roundRect(180, 110, 600, 320, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Window traffic dots
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(208, 136, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(228, 136, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(248, 136, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 22px Inter, system-ui, sans-serif';
    ctx.fillText('ShareX Studio — Capture & Annotate', 220, 205);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '14px Inter, system-ui, sans-serif';
    ctx.fillText('Click "Screen" or "Window" above to capture your desktop,', 220, 240);
    ctx.fillText('paste any image (Ctrl+V), or use the 20+ tools above.', 220, 264);

    // Sample code / key badge for testing Smart Eraser / Blur / Pixelate / Magnify
    ctx.fillStyle = '#27272A';
    ctx.beginPath();
    ctx.roundRect(220, 295, 520, 56, 10);
    ctx.fill();
    ctx.fillStyle = '#38BDF8';
    ctx.font = '13px monospace';
    ctx.fillText('API_SECRET_TOKEN = "sk_live_98a7bc65d43e21f0_demo"', 240, 328);
  }
  return c.toDataURL('image/png');
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const PENDING_STUDIO_IMAGE_KEY = 'quickapps_pending_studio_screenshot_v1';
const SCREENSHOTS_GALLERY_KEY = 'quickapps_screenshots_gallery_v1';

interface SavedScreenshotItem {
  id: string;
  dataUrl: string;
  createdAt: number;
}

export const ScreenshotExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stickerInputRef = useRef<HTMLInputElement | null>(null);

  const [gallery, setGallery] = useState<SavedScreenshotItem[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SCREENSHOTS_GALLERY_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [centerView, setCenterView] = useState<'gallery' | 'editor'>(() => {
    try {
      return localStorage.getItem(PENDING_STUDIO_IMAGE_KEY) ? 'editor' : 'gallery';
    } catch {
      return 'gallery';
    }
  });
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(null);
  const [capturedDataUrl, setCapturedDataUrl] = useState<string>('');
  const [hasUserCapture, setHasUserCapture] = useState<boolean>(false);
  const [showExpandPreview, setShowExpandPreview] = useState<boolean>(false);
  const [baseDataUrlHistory, setBaseDataUrlHistory] = useState<string[]>([]);

  const [activeTool, setActiveTool] = useState<ShareXTool>('arrow');
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [redoStack, setRedoStack] = useState<AnnotationItem[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [strokeColor, setStrokeColor] = useState<string>('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [textValue, setTextValue] = useState<string>('Note');
  const [activeEmoji, setActiveEmoji] = useState<string>('🔥');
  const [stepCounter, setStepCounter] = useState<number>(1);

  const [bgPreset, setBgPreset] = useState<StudioBgPreset>('none');
  const [showEffectsPopover, setShowEffectsPopover] = useState<boolean>(false);
  const [showWindowPicker, setShowWindowPicker] = useState<boolean>(false);
  const [windowSources, setWindowSources] = useState<DesktopCaptureSource[]>([]);

  const [effects, setEffects] = useState<ImageEffectsState>({
    watermarkEnabled: false,
    watermarkText: 'quickapps',
    borderEnabled: false,
    shadowEnabled: true,
    grayscale: false,
    invert: false,
  });

  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [draftItem, setDraftItem] = useState<AnnotationItem | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>('');
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? '' : curr));
    }, 2400);
  };

  const loadBaseImageFromDataUrl = useCallback(
    (dataUrl: string, pushHistory = true, isCapture = true) => {
      const img = new Image();
      img.onload = () => {
        setBaseImage(img);
        setCapturedDataUrl(dataUrl);
        if (isCapture) {
          setHasUserCapture(true);
          try {
            localStorage.setItem(PENDING_STUDIO_IMAGE_KEY, dataUrl);
          } catch {
            // ignore
          }
          setGallery((prev) => {
            const filtered = prev.filter((item) => item.dataUrl !== dataUrl);
            const next = [{ id: `shot-${Date.now()}`, dataUrl, createdAt: Date.now() }, ...filtered].slice(0, 18);
            try {
              localStorage.setItem(SCREENSHOTS_GALLERY_KEY, JSON.stringify(next));
            } catch {
              // ignore quota
            }
            return next;
          });
        }
        if (pushHistory) {
          setBaseDataUrlHistory((prev) => [...prev.slice(-8), dataUrl]);
        }
      };
      img.src = dataUrl;
    },
    []
  );

  // Initialize from pending studio screenshot or starter canvas (stay in Edge Dock unless user clicks Fullscreen)
  useEffect(() => {
    try {
      const pending = localStorage.getItem(PENDING_STUDIO_IMAGE_KEY);
      if (pending && pending.startsWith('data:image/')) {
        loadBaseImageFromDataUrl(pending, true, true);
        return;
      }
    } catch {
      // ignore
    }
    if (isCentered) {
      const starter = createStarterCanvasDataUrl();
      loadBaseImageFromDataUrl(starter, false, false);
    }
  }, [isCentered, loadBaseImageFromDataUrl]);

  const handleOpenInCenterDock = () => {
    playHapticSound('launch');
    try {
      const canvasUrl = canvasRef.current?.toDataURL('image/png') || capturedDataUrl;
      if (canvasUrl) {
        localStorage.setItem(PENDING_STUDIO_IMAGE_KEY, canvasUrl);
      }
    } catch {
      // ignore
    }
    if (window.electronAPI?.setWindowPresentation) {
      void window.electronAPI.setWindowPresentation('center', 'screenshot');
    }
  };

  // Listen for Ctrl+V clipboard image paste and Delete key for selected annotation
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = (ev) => {
            const res = ev.target?.result as string;
            if (res) {
              setAnnotations([]);
              loadBaseImageFromDataUrl(res, true);
              playHapticSound('drop');
              flashStatus('Pasted image from clipboard');
            }
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        setAnnotations((prev) => prev.filter((a) => a.id !== selectedId));
        setSelectedId(null);
        playHapticSound('click');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  });

  // Render full composite (Background + Base Image + Effects + All Annotations) onto HTML5 Canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !baseImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pad = bgPreset === 'none' ? 0 : 36;
    const totalW = baseImage.width + pad * 2;
    const totalH = baseImage.height + pad * 2;

    if (canvas.width !== totalW || canvas.height !== totalH) {
      canvas.width = totalW;
      canvas.height = totalH;
    }

    ctx.clearRect(0, 0, totalW, totalH);

    // 1. Background Frame Preset
    if (bgPreset !== 'none') {
      const grad = ctx.createLinearGradient(0, 0, totalW, totalH);
      if (bgPreset === 'obsidian') {
        grad.addColorStop(0, '#090D16');
        grad.addColorStop(1, '#1E293B');
      } else if (bgPreset === 'ocean') {
        grad.addColorStop(0, '#0EA5E9');
        grad.addColorStop(1, '#6366F1');
      } else if (bgPreset === 'sunset') {
        grad.addColorStop(0, '#F97316');
        grad.addColorStop(1, '#EC4899');
      } else {
        grad.addColorStop(0, '#F8FAFC');
        grad.addColorStop(1, '#CBD5E1');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, totalW, totalH);
    }

    // 2. Base Image with Optional Filter Effects & Drop Shadow
    ctx.save();
    const filters: string[] = [];
    if (effects.grayscale) filters.push('grayscale(100%)');
    if (effects.invert) filters.push('invert(100%)');
    if (filters.length > 0) {
      ctx.filter = filters.join(' ');
    }

    if (bgPreset !== 'none' && effects.shadowEnabled) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
    }

    ctx.drawImage(baseImage, pad, pad);
    ctx.restore();

    if (effects.borderEnabled) {
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(pad + 1.5, pad + 1.5, baseImage.width - 3, baseImage.height - 3);
      ctx.restore();
    }

    // 3. Draw Annotations (including active draft item)
    const allItems = draftItem ? [...annotations, draftItem] : annotations;

    for (const item of allItems) {
      ctx.save();
      const rx = Math.min(item.x, item.x + item.w);
      const ry = Math.min(item.y, item.y + item.h);
      const rw = Math.abs(item.w);
      const rh = Math.abs(item.h);

      switch (item.tool) {
        case 'rectangle': {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = item.strokeWidth;
          ctx.strokeRect(rx, ry, rw, rh);
          break;
        }
        case 'ellipse': {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = item.strokeWidth;
          ctx.beginPath();
          ctx.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'line': {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = item.strokeWidth;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(item.x, item.y);
          ctx.lineTo(item.x + item.w, item.y + item.h);
          ctx.stroke();
          break;
        }
        case 'arrow': {
          const x1 = item.x;
          const y1 = item.y;
          const x2 = item.x + item.w;
          const y2 = item.y + item.h;
          const headLen = Math.max(12, item.strokeWidth * 4);
          const angle = Math.atan2(y2 - y1, x2 - x1);

          ctx.strokeStyle = item.color;
          ctx.fillStyle = item.color;
          ctx.lineWidth = item.strokeWidth;
          ctx.lineCap = 'round';

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(
            x2 - headLen * Math.cos(angle - Math.PI / 6),
            y2 - headLen * Math.sin(angle - Math.PI / 6)
          );
          ctx.lineTo(
            x2 - headLen * Math.cos(angle + Math.PI / 6),
            y2 - headLen * Math.sin(angle + Math.PI / 6)
          );
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'freehand': {
          const pts = item.points || [];
          if (pts.length > 1) {
            ctx.strokeStyle = item.color;
            ctx.lineWidth = item.strokeWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            ctx.stroke();
          }
          break;
        }
        case 'highlight': {
          ctx.fillStyle = item.color;
          ctx.globalAlpha = 0.32;
          ctx.fillRect(rx, ry, rw, rh);
          break;
        }
        case 'smarteraser': {
          ctx.fillStyle = item.sampledColor || '#18181B';
          ctx.fillRect(rx, ry, rw, rh);
          break;
        }
        case 'blur': {
          if (rw > 2 && rh > 2) {
            ctx.beginPath();
            ctx.rect(rx, ry, rw, rh);
            ctx.clip();
            ctx.filter = 'blur(9px)';
            ctx.drawImage(baseImage, pad, pad);
          }
          break;
        }
        case 'pixelate': {
          if (rw > 4 && rh > 4) {
            const blockSize = 10;
            const sw = Math.max(1, Math.floor(rw / blockSize));
            const sh = Math.max(1, Math.floor(rh / blockSize));
            const off = document.createElement('canvas');
            off.width = sw;
            off.height = sh;
            const octx = off.getContext('2d');
            if (octx) {
              octx.imageSmoothingEnabled = false;
              octx.drawImage(
                canvas,
                rx,
                ry,
                rw,
                rh,
                0,
                0,
                sw,
                sh
              );
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(off, 0, 0, sw, sh, rx, ry, rw, rh);
              ctx.imageSmoothingEnabled = true;
            }
          }
          break;
        }
        case 'magnify': {
          const cx = rx + rw / 2;
          const cy = ry + rh / 2;
          const radius = Math.max(36, Math.min(rw, rh) / 2);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.clip();
          // Draw 2x magnified region from baseImage
          const srcX = cx - pad - radius / 2;
          const srcY = cy - pad - radius / 2;
          ctx.drawImage(
            baseImage,
            srcX,
            srcY,
            radius,
            radius,
            cx - radius,
            cy - radius,
            radius * 2,
            radius * 2
          );
          ctx.restore();

          ctx.strokeStyle = item.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'spotlight': {
          if (rw > 4 && rh > 4) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
            // Top
            ctx.fillRect(0, 0, totalW, ry);
            // Bottom
            ctx.fillRect(0, ry + rh, totalW, totalH - (ry + rh));
            // Left
            ctx.fillRect(0, ry, rx, rh);
            // Right
            ctx.fillRect(rx + rw, ry, totalW - (rx + rw), rh);

            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(rx, ry, rw, rh);
          }
          break;
        }
        case 'text': {
          const label = item.text || 'Note';
          const fontSize = Math.max(15, item.strokeWidth * 6);
          ctx.font = `bold ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = item.color;
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 4;
          ctx.fillText(label, item.x, item.y);
          break;
        }
        case 'speech': {
          const label = item.text || 'Comment';
          ctx.font = 'bold 14px Inter, system-ui, sans-serif';
          const metrics = ctx.measureText(label);
          const boxW = Math.max(90, metrics.width + 26, rw);
          const boxH = Math.max(38, rh);

          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 2.5;

          ctx.beginPath();
          ctx.roundRect(rx, ry, boxW, boxH, 10);
          ctx.fill();
          ctx.stroke();

          // Tail triangle
          ctx.beginPath();
          ctx.moveTo(rx + 18, ry + boxH);
          ctx.lineTo(rx + 10, ry + boxH + 12);
          ctx.lineTo(rx + 30, ry + boxH);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0F172A';
          ctx.fillText(label, rx + 13, ry + boxH / 2 + 5);
          break;
        }
        case 'step': {
          const num = item.stepNumber || 1;
          const r = 14;
          ctx.fillStyle = item.color;
          ctx.beginPath();
          ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 13px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(num), item.x, item.y);
          break;
        }
        case 'emoji': {
          ctx.font = '28px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.emoji || '🔥', item.x, item.y);
          break;
        }
        case 'cursor': {
          // Draw crisp pointer cursor arrow
          const cx = item.x;
          const cy = item.y;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx, cy + 22);
          ctx.lineTo(cx + 6, cy + 17);
          ctx.lineTo(cx + 11, cy + 26);
          ctx.lineTo(cx + 14, cy + 24);
          ctx.lineTo(cx + 9, cy + 15);
          ctx.lineTo(cx + 16, cy + 15);
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#0F172A';
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'image': {
          if (item.imageElement) {
            ctx.drawImage(
              item.imageElement,
              rx,
              ry,
              Math.max(48, rw),
              Math.max(48, rh)
            );
          }
          break;
        }
        case 'crop':
        case 'cutout': {
          // Preview dashed selection box while dragging
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
          ctx.fillRect(rx, ry, rw, rh);
          break;
        }
        default:
          break;
      }

      // Highlight selection frame if selected in 'select' mode
      if (item.id === selectedId) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(rx - 4, ry - 4, Math.max(24, rw) + 8, Math.max(24, rh) + 8);
      }

      ctx.restore();
    }

    // 4. Watermark Overlay (Image Effects)
    if (effects.watermarkEnabled && effects.watermarkText.trim()) {
      ctx.save();
      const wm = effects.watermarkText.trim();
      ctx.font = 'bold 12px Inter, system-ui, sans-serif';
      const tw = ctx.measureText(wm).width;
      const bx = totalW - tw - 28;
      const by = totalH - 30;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + 16, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(wm, bx + 8, by + 15);
      ctx.restore();
    }
  }, [baseImage, bgPreset, effects, annotations, draftItem, selectedId, strokeColor]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const sampleCanvasPixelHex = (x: number, y: number): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '#18181B';
    const ctx = canvas.getContext('2d');
    if (!ctx) return '#18181B';
    const px = ctx.getImageData(
      Math.max(0, Math.min(canvas.width - 1, x)),
      Math.max(0, Math.min(canvas.height - 1, y)),
      1,
      1
    ).data;
    return `rgb(${px[0]}, ${px[1]}, ${px[2]})`;
  };

  const commitAnnotation = (newItem: AnnotationItem) => {
    setAnnotations((prev) => [...prev, newItem]);
    setRedoStack([]);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getCanvasCoords(e);

    if (activeTool === 'select') {
      // Find topmost annotation under cursor
      const hit = [...annotations].reverse().find((a) => {
        const rx = Math.min(a.x, a.x + a.w) - 12;
        const ry = Math.min(a.y, a.y + a.h) - 12;
        const rw = Math.max(28, Math.abs(a.w)) + 24;
        const rh = Math.max(28, Math.abs(a.h)) + 24;
        return x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
      });
      if (hit) {
        setSelectedId(hit.id);
        setDragOffset({ dx: x - hit.x, dy: y - hit.y });
        setIsDrawing(true);
      } else {
        setSelectedId(null);
      }
      return;
    }

    // Single-click stamp tools
    if (activeTool === 'step') {
      commitAnnotation({
        id: `ann-${Date.now()}`,
        tool: 'step',
        x,
        y,
        w: 28,
        h: 28,
        color: strokeColor,
        strokeWidth,
        stepNumber: stepCounter,
      });
      setStepCounter((c) => c + 1);
      playHapticSound('click');
      return;
    }

    if (activeTool === 'emoji') {
      commitAnnotation({
        id: `ann-${Date.now()}`,
        tool: 'emoji',
        x,
        y,
        w: 32,
        h: 32,
        color: strokeColor,
        strokeWidth,
        emoji: activeEmoji,
      });
      playHapticSound('click');
      return;
    }

    if (activeTool === 'cursor') {
      commitAnnotation({
        id: `ann-${Date.now()}`,
        tool: 'cursor',
        x,
        y,
        w: 24,
        h: 24,
        color: strokeColor,
        strokeWidth,
      });
      playHapticSound('click');
      return;
    }

    if (activeTool === 'text') {
      commitAnnotation({
        id: `ann-${Date.now()}`,
        tool: 'text',
        x,
        y,
        w: 100,
        h: 28,
        color: strokeColor,
        strokeWidth,
        text: textValue || 'Note',
      });
      playHapticSound('click');
      return;
    }

    if (activeTool === 'image') {
      stickerInputRef.current?.click();
      return;
    }

    // Drag-based tools
    setIsDrawing(true);
    const sampledColor =
      activeTool === 'smarteraser' ? sampleCanvasPixelHex(x, y) : undefined;

    setDraftItem({
      id: `ann-${Date.now()}`,
      tool: activeTool,
      x,
      y,
      w: 0,
      h: 0,
      points: activeTool === 'freehand' ? [{ x, y }] : undefined,
      color: strokeColor,
      strokeWidth,
      text: activeTool === 'speech' ? textValue || 'Comment' : undefined,
      sampledColor,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const { x, y } = getCanvasCoords(e);

    if (activeTool === 'select' && selectedId && dragOffset) {
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedId
            ? { ...a, x: x - dragOffset.dx, y: y - dragOffset.dy }
            : a
        )
      );
      return;
    }

    if (!draftItem) return;

    if (draftItem.tool === 'freehand') {
      setDraftItem((prev) =>
        prev
          ? {
              ...prev,
              points: [...(prev.points || []), { x, y }],
            }
          : null
      );
      return;
    }

    setDraftItem((prev) =>
      prev
        ? {
            ...prev,
            w: x - prev.x,
            h: y - prev.y,
          }
        : null
    );
  };

  const applyCropOrCutOut = (item: AnnotationItem) => {
    const canvas = canvasRef.current;
    if (!canvas || !baseImage) return;

    const rx = Math.max(0, Math.min(item.x, item.x + item.w));
    const ry = Math.max(0, Math.min(item.y, item.y + item.h));
    const rw = Math.min(canvas.width - rx, Math.abs(item.w));
    const rh = Math.min(canvas.height - ry, Math.abs(item.h));
    if (rw < 16 || rh < 16) return;

    if (item.tool === 'crop') {
      const out = document.createElement('canvas');
      out.width = rw;
      out.height = rh;
      const octx = out.getContext('2d');
      if (octx) {
        octx.drawImage(canvas, rx, ry, rw, rh, 0, 0, rw, rh);
        setAnnotations([]);
        setBgPreset('none');
        loadBaseImageFromDataUrl(out.toDataURL('image/png'), true);
        playHapticSound('launch');
        flashStatus(`Cropped to ${rw}×${rh}px`);
      }
      return;
    }

    if (item.tool === 'cutout') {
      // Slice out horizontal band if wider than tall, else vertical band
      const isHorizontalSlice = rw >= rh;
      const out = document.createElement('canvas');
      const octx = out.getContext('2d');
      if (!octx) return;

      if (isHorizontalSlice) {
        out.width = canvas.width;
        out.height = Math.max(20, canvas.height - rh);
        // Top part above ry
        octx.drawImage(canvas, 0, 0, canvas.width, ry, 0, 0, canvas.width, ry);
        // Bottom part below ry + rh
        const botH = canvas.height - (ry + rh);
        if (botH > 0) {
          octx.drawImage(
            canvas,
            0,
            ry + rh,
            canvas.width,
            botH,
            0,
            ry,
            canvas.width,
            botH
          );
        }
      } else {
        out.width = Math.max(20, canvas.width - rw);
        out.height = canvas.height;
        // Left part
        octx.drawImage(canvas, 0, 0, rx, canvas.height, 0, 0, rx, canvas.height);
        // Right part
        const rightW = canvas.width - (rx + rw);
        if (rightW > 0) {
          octx.drawImage(
            canvas,
            rx + rw,
            0,
            rightW,
            canvas.height,
            rx,
            0,
            rightW,
            canvas.height
          );
        }
      }

      setAnnotations([]);
      setBgPreset('none');
      loadBaseImageFromDataUrl(out.toDataURL('image/png'), true);
      playHapticSound('launch');
      flashStatus('Cut out region & stitched');
    }
  };

  const handleMouseUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    setDragOffset(null);

    if (!draftItem) return;

    if (draftItem.tool === 'crop' || draftItem.tool === 'cutout') {
      const itemToApply = draftItem;
      setDraftItem(null);
      setTimeout(() => applyCropOrCutOut(itemToApply), 10);
      return;
    }

    if (
      draftItem.tool === 'freehand' ||
      Math.abs(draftItem.w) > 4 ||
      Math.abs(draftItem.h) > 4 ||
      draftItem.tool === 'speech' ||
      draftItem.tool === 'magnify'
    ) {
      commitAnnotation({
        ...draftItem,
        w: draftItem.w === 0 ? 110 : draftItem.w,
        h: draftItem.h === 0 ? 48 : draftItem.h,
      });
    }
    setDraftItem(null);
  };

  const handleUndo = () => {
    if (annotations.length > 0) {
      const next = annotations.slice(0, -1);
      setRedoStack((r) => [...r, annotations]);
      setAnnotations(next);
      playHapticSound('click');
      return;
    }
    if (baseDataUrlHistory.length > 1) {
      const prevUrl = baseDataUrlHistory[baseDataUrlHistory.length - 2];
      setBaseDataUrlHistory((h) => h.slice(0, -1));
      loadBaseImageFromDataUrl(prevUrl, false);
      playHapticSound('click');
    }
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setAnnotations(restored);
    playHapticSound('click');
  };

  const handleCaptureScreen = async () => {
    playHapticSound('click');
    const res = await captureDesktopScreen();
    if (res.success && res.dataUrl) {
      setAnnotations([]);
      loadBaseImageFromDataUrl(res.dataUrl, true);
      playHapticSound('launch');
      flashStatus('Captured fullscreen display');
    }
  };

  const handleOpenWindowPicker = async () => {
    playHapticSound('click');
    const list = await listDesktopCaptureSources();
    setWindowSources(list);
    setShowWindowPicker(true);
  };

  const handleCopyCanvas = async () => {
    playHapticSound('click');
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            setCopied(true);
            flashStatus('Copied image to clipboard');
            setTimeout(() => setCopied(false), 1600);
          }
        } catch {
          // ignore
        }
      }, 'image/png');
      return;
    }

    if (capturedDataUrl) {
      try {
        const res = await fetch(capturedDataUrl);
        const blob = await res.blob();
        if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setCopied(true);
          flashStatus('Copied screenshot to clipboard');
          setTimeout(() => setCopied(false), 1600);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSaveCanvas = async () => {
    playHapticSound('click');
    const dataUrl = canvasRef.current
      ? canvasRef.current.toDataURL('image/png')
      : capturedDataUrl;
    if (!dataUrl) return;
    const bytes = dataUrlToUint8Array(dataUrl);
    const saved = await saveBinaryFile(`sharex_capture_${Date.now()}.png`, bytes);
    if (saved.success && saved.outputPath) {
      setLastSavedPath(saved.outputPath);
      playHapticSound('launch');
      flashStatus('Saved PNG');
    }
  };

  const TOOLS: Array<{ id: ShareXTool; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'select', label: 'Select', icon: MousePointer },
    { id: 'rectangle', label: 'Rectangle', icon: Square },
    { id: 'ellipse', label: 'Ellipse', icon: Circle },
    { id: 'line', label: 'Line', icon: Minus },
    { id: 'arrow', label: 'Arrow', icon: MoveUpRight },
    { id: 'freehand', label: 'Freehand', icon: Pen },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'speech', label: 'Speech Balloon', icon: MessageSquare },
    { id: 'step', label: 'Step', icon: Hash },
    { id: 'image', label: 'Insert Image', icon: ImagePlus },
    { id: 'emoji', label: 'Emoji', icon: Smile },
    { id: 'cursor', label: 'Cursor Stamp', icon: MousePointerClick },
    { id: 'highlight', label: 'Highlight', icon: Highlighter },
    { id: 'smarteraser', label: 'Smart Eraser', icon: Eraser },
    { id: 'blur', label: 'Blur', icon: Droplets },
    { id: 'pixelate', label: 'Pixelate', icon: Grid },
    { id: 'magnify', label: 'Magnify', icon: ZoomIn },
    { id: 'spotlight', label: 'Spotlight', icon: Sun },
    { id: 'crop', label: 'Crop', icon: Crop },
    { id: 'cutout', label: 'Cut Out', icon: Scissors },
  ];

  // ==========================================================================
  // EDGE DOCK COMPACT CAPTURE & PREVIEW MODE (!isCentered)
  // ==========================================================================
  if (!isCentered) {
    return (
      <div className="relative flex flex-col h-full overflow-hidden text-xs select-none">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
              const url = ev.target?.result as string;
              if (url) {
                setAnnotations([]);
                loadBaseImageFromDataUrl(url, true, true);
                playHapticSound('drop');
              }
            };
            reader.readAsDataURL(file);
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between p-3.5 border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={onBack}
            title="Back to Extensions"
            className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-lg text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-semibold text-xs">Screenshot</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Open image file"
              className="p-1.5 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Edge Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* Screen & Window Capture Options */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCaptureScreen}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] shadow-xs hover:opacity-90 transition-all cursor-pointer"
            >
              <Monitor className="w-4 h-4" />
              <span>Screen</span>
            </button>

            <button
              type="button"
              onClick={handleOpenWindowPicker}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl bg-white/80 dark:bg-zinc-900/70 text-slate-800 dark:text-zinc-100 border border-black/[0.06] dark:border-white/[0.08] hover:border-black/20 dark:hover:border-white/20 font-semibold text-[11px] transition-all cursor-pointer"
            >
              <AppWindow className="w-4 h-4" />
              <span>Window</span>
            </button>
          </div>

          {/* Window Picker Grid inside Edge Dock */}
          {showWindowPicker && (
            <div className="p-2.5 rounded-2xl bg-white/90 dark:bg-zinc-900/80 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-600 dark:text-zinc-300">
                  Select Window or Display
                </span>
                <button
                  type="button"
                  onClick={() => setShowWindowPicker(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {windowSources.length === 0 ? (
                <div className="text-[10px] text-slate-400 py-2 text-center">
                  No windows found
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {windowSources.map((src) => (
                    <div
                      key={src.id}
                      onClick={() => {
                        setAnnotations([]);
                        loadBaseImageFromDataUrl(src.dataUrl, true, true);
                        setShowWindowPicker(false);
                        playHapticSound('launch');
                        flashStatus(`Captured ${src.name}`);
                      }}
                      className="p-1.5 rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-slate-50 dark:bg-zinc-800/70 hover:border-slate-400 cursor-pointer space-y-1"
                    >
                      <img
                        src={src.dataUrl}
                        alt={src.name}
                        className="w-full h-14 object-cover rounded-lg"
                      />
                      <div className="text-[9px] font-medium text-slate-700 dark:text-zinc-200 truncate">
                        {src.name}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {statusMsg && (
            <div className="flex items-center justify-between p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
              <div className="flex items-center gap-1.5 truncate">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{statusMsg}</span>
              </div>
              {lastSavedPath && (
                <button
                  type="button"
                  onClick={() => void revealInExplorer(lastSavedPath)}
                  className="underline font-semibold cursor-pointer ml-2 shrink-0"
                >
                  Open
                </button>
              )}
            </div>
          )}

          {/* Captured Screenshot Preview Card with Expand & Fullscreen (Center Dock) Icons */}
          {hasUserCapture && capturedDataUrl ? (
            <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/70 border border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
              <div className="relative group rounded-xl overflow-hidden border border-black/[0.06] dark:border-white/[0.08] bg-slate-950/80">
                <img
                  src={capturedDataUrl}
                  alt="Captured Screenshot"
                  onClick={() => {
                    setShowExpandPreview(true);
                    playHapticSound('click');
                  }}
                  className="w-full max-h-44 object-contain cursor-zoom-in"
                />

                {/* Preview expansion stays in the edge dock; fullscreen opens the editor. */}
                <div className="absolute top-2 right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowExpandPreview(true);
                      playHapticSound('click');
                    }}
                    title="Expand Preview"
                    className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 backdrop-blur-md shadow-sm transition-all cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenInCenterDock}
                    title="Fullscreen — Open in Center Dock Editor"
                    className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black/90 backdrop-blur-md shadow-sm transition-all cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Action Bar below Preview */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowExpandPreview(true);
                    playHapticSound('click');
                  }}
                  title="Expand Preview"
                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 text-[10px] font-semibold cursor-pointer"
                >
                  <ZoomIn className="w-3 h-3" />
                  <span>Expand</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyCanvas}
                  title="Copy screenshot"
                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 text-[10px] font-semibold cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveCanvas}
                  title="Save PNG"
                  className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 text-[10px] font-semibold cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleOpenInCenterDock}
                title="Fullscreen in Center Dock"
                className="w-full py-2 px-3 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fullscreen in Center Dock</span>
              </button>
            </div>
          ) : (
            <div className="py-8 px-3 text-center space-y-2 rounded-2xl border border-dashed border-black/10 dark:border-white/15 bg-white/50 dark:bg-zinc-900/40">
              <Monitor className="w-5 h-5 text-slate-400 dark:text-zinc-500 mx-auto" />
              <div className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                Choose Screen or Window above
              </div>
              <div className="text-[10px] text-slate-400 dark:text-zinc-500">
                Preview your capture here, expand it, or open in the Center Dock editor
              </div>
            </div>
          )}
        </div>

        {/* Expanded Image Preview Lightbox Overlay */}
        {showExpandPreview && capturedDataUrl && (
          <div
            onClick={() => setShowExpandPreview(false)}
            className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-3 animate-fade-in"
          >
            <div className="flex items-center justify-between pb-2 shrink-0">
              <span className="text-[11px] font-semibold text-white">
                Expanded Preview
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenInCenterDock();
                  }}
                  title="Fullscreen in Center Dock"
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-semibold cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Center Studio</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowExpandPreview(false)}
                  className="p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 flex items-center justify-center overflow-auto">
              <img
                src={capturedDataUrl}
                alt="Expanded Screenshot"
                onClick={(e) => e.stopPropagation()}
                className="max-w-full max-h-full object-contain rounded-xl shadow-2xl border border-white/15"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (ev) => {
            const url = ev.target?.result as string;
            if (url) {
              setAnnotations([]);
              loadBaseImageFromDataUrl(url, true);
              playHapticSound('drop');
            }
          };
          reader.readAsDataURL(file);
        }}
      />
      <input
        ref={stickerInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = (ev) => {
            const url = ev.target?.result as string;
            if (url) {
              const img = new Image();
              img.onload = () => {
                commitAnnotation({
                  id: `ann-${Date.now()}`,
                  tool: 'image',
                  x: 80,
                  y: 80,
                  w: Math.min(220, img.width),
                  h: Math.min(220, img.height),
                  color: strokeColor,
                  strokeWidth,
                  imageElement: img,
                });
                setActiveTool('select');
              };
              img.src = url;
            }
          };
          reader.readAsDataURL(file);
        }}
      />

      {/* Centered Gallery Home (when no screenshot is actively being edited) */}
      {centerView === 'gallery' ? (
        <div className="relative flex flex-col flex-1 min-h-0 overflow-hidden bg-black text-white select-none">
          <div
            style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
            className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0"
          >
            <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onBack}
                title="Back to Central Dock"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold tracking-tight">Screenshot Studio</span>
            </div>
            <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-medium text-zinc-200 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                <span>Open Image</span>
              </button>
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

          <div className="flex-1 overflow-y-auto p-5">
            {gallery.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center py-20 text-center space-y-2 text-zinc-500">
                <Camera className="w-10 h-10 opacity-40" />
                <div className="text-sm font-semibold text-zinc-300">No Captured Screenshots Yet</div>
                <div className="text-xs">Click the floating capture button in the bottom-right to take a screenshot.</div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3.5">
                {gallery.map((shot) => (
                  <div
                    key={shot.id}
                    onClick={() => {
                      loadBaseImageFromDataUrl(shot.dataUrl, false, false);
                      setAnnotations([]);
                      setCenterView('editor');
                    }}
                    className="group relative rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] overflow-hidden cursor-pointer transition-all"
                  >
                    <img
                      src={shot.dataUrl}
                      alt="Captured screenshot"
                      className="w-full h-44 object-cover bg-zinc-950"
                    />
                    <div className="p-2.5 flex items-center justify-between text-[10px] text-zinc-400">
                      <span>{new Date(shot.createdAt).toLocaleTimeString()}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGallery((prev) => {
                            const next = prev.filter((s) => s.id !== shot.id);
                            localStorage.setItem(SCREENSHOTS_GALLERY_KEY, JSON.stringify(next));
                            return next;
                          });
                        }}
                        className="p-1 rounded-lg hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tiny Floating Rounded Capture Button in Bottom-Right */}
          <button
            type="button"
            onClick={async () => {
              await handleCaptureScreen();
              setCenterView('editor');
            }}
            title="Capture New Screenshot"
            className="absolute bottom-5 right-5 z-50 w-12 h-12 rounded-full bg-white text-black shadow-xl flex items-center justify-center hover:scale-105 transition-transform cursor-pointer border border-white/20"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <>
      {/* Top Studio Header Bar (Clean File-Studio Style, no Screen/Window div) */}
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="mx-3 mt-3 px-3 py-2 rounded-2xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] shadow-xl flex items-center justify-between gap-2 shrink-0 whitespace-nowrap"
      >
        <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCenterView('gallery')}
            title="Back to Screenshot Gallery"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/[0.08] text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="font-semibold text-[11px]">Gallery</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Open image file"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-white text-[11px] font-medium transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
            <span>Open</span>
          </button>
        </div>

        {/* Right Actions: History + Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isCentered && window.electronAPI?.setWindowPresentation && (
            <button
              type="button"
              onClick={() => void window.electronAPI?.setWindowPresentation('center', 'screenshot')}
              title="Expand in Center Window"
              className="p-1.5 rounded-full bg-[#14151a] border border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[#14151a] border border-white/[0.08]">
            <button
              type="button"
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              title="Redo"
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnnotations([]);
                setStepCounter(1);
                playHapticSound('click');
              }}
              title="Clear annotations"
              className="p-1.5 rounded-full text-zinc-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyCanvas}
            title="Copy image to clipboard"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#14151a] hover:bg-white/10 border border-white/[0.1] text-zinc-200 text-[11px] font-medium transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => void centerFullscreen()}
            title="Toggle Fullscreen"
            className="p-1.5 rounded-xl bg-white/[0.06] border border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/15 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSaveCanvas}
            title="Save PNG"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#6965db] text-white hover:bg-[#5753d0] text-[11px] font-semibold transition-colors cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* Main Studio Workspace: Floating Excalidraw-Style Left Tool Rail + Center Canvas Stage */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-[#0a0b0e] text-white">
        {/* Left Vertical Tool Rail */}
        <aside className="w-12 shrink-0 m-3 mr-0 rounded-2xl bg-[#121318]/90 backdrop-blur-xl border border-white/[0.1] shadow-xl py-2 flex flex-col items-center gap-1 overflow-y-auto no-scrollbar">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTool(t.id);
                  playHapticSound('click');
                }}
                title={t.label}
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-[#6965db] text-white shadow-sm scale-105'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </aside>

        {/* Right Stage Column */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Context Sub-Toolbar (Floating Rounded Pill) */}
          <div className="mx-3 mt-3 px-3 py-1.5 rounded-2xl bg-[#121318]/85 backdrop-blur-xl border border-white/[0.09] shadow-lg flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Swatches Capsule */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#14151a] border border-white/[0.08]">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setStrokeColor(hex);
                      playHapticSound('click');
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-3.5 h-3.5 rounded-full border transition-transform cursor-pointer ${
                      strokeColor === hex
                        ? 'scale-125 border-white ring-1 ring-white/40'
                        : 'border-white/20 hover:scale-110'
                    }`}
                  />
                ))}
              </div>

              {/* Stroke Width Capsule */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[#14151a] border border-white/[0.08]">
                {[2, 4, 6].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setStrokeWidth(w)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                      strokeWidth === w
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {w}px
                  </button>
                ))}
              </div>

              {/* Background Frame Cycle Pill */}
              <button
                type="button"
                onClick={() => {
                  const order: StudioBgPreset[] = ['none', 'obsidian', 'ocean', 'sunset', 'light'];
                  const next = order[(order.indexOf(bgPreset) + 1) % order.length];
                  setBgPreset(next);
                  playHapticSound('click');
                }}
                title="Cycle Studio Background Frame"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                  bgPreset !== 'none'
                    ? 'bg-white text-black border-white'
                    : 'bg-[#14151a] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                <Frame className="w-3 h-3" />
                <span>Frame: {BG_PRESETS.find((b) => b.id === bgPreset)?.label}</span>
              </button>

              {/* Image Effects Toggle Pill */}
              <button
                type="button"
                onClick={() => {
                  setShowEffectsPopover((v) => !v);
                  playHapticSound('click');
                }}
                title="Image Effects & Watermark"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showEffectsPopover || effects.watermarkEnabled || effects.grayscale || effects.invert
                    ? 'bg-white text-black border-white'
                    : 'bg-[#14151a] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Effects</span>
              </button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {(activeTool === 'text' || activeTool === 'speech') && (
                <input
                  type="text"
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  placeholder="Label text..."
                  className="px-2.5 py-1 rounded-full bg-[#14151a] border border-white/[0.1] text-[10px] text-white placeholder-zinc-500 w-36 focus:outline-none focus:border-white/30"
                />
              )}

              {activeTool === 'emoji' && (
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14151a] border border-white/[0.08]">
                  {EMOJI_PRESETS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setActiveEmoji(em)}
                      className={`px-1 py-0.5 rounded-full text-xs cursor-pointer ${
                        activeEmoji === em ? 'bg-white/15' : 'hover:bg-white/10'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <span className="px-2.5 py-0.5 rounded-full bg-[#14151a] border border-white/[0.06] text-[10px] text-zinc-400 font-mono">
                <strong className="text-zinc-200 capitalize">{activeTool}</strong>
              </span>
            </div>
          </div>

          {/* Image Effects & Watermark Drawer */}
          {showEffectsPopover && (
            <div className="px-3.5 py-2 bg-[#111216] border-b border-white/[0.06] flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() =>
                  setEffects((prev) => ({ ...prev, watermarkEnabled: !prev.watermarkEnabled }))
                }
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer border transition-colors ${
                  effects.watermarkEnabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#18191e] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                Watermark
              </button>
              {effects.watermarkEnabled && (
                <input
                  type="text"
                  value={effects.watermarkText}
                  onChange={(e) =>
                    setEffects((prev) => ({ ...prev, watermarkText: e.target.value }))
                  }
                  placeholder="Watermark text"
                  className="px-2.5 py-1 rounded-full bg-[#18191e] border border-white/[0.1] text-[10px] text-white w-32 focus:outline-none"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setEffects((prev) => ({ ...prev, borderEnabled: !prev.borderEnabled }))
                }
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer border transition-colors ${
                  effects.borderEnabled
                    ? 'bg-white text-black border-white'
                    : 'bg-[#18191e] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                Border
              </button>
              <button
                type="button"
                onClick={() => setEffects((prev) => ({ ...prev, grayscale: !prev.grayscale }))}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer border transition-colors ${
                  effects.grayscale
                    ? 'bg-white text-black border-white'
                    : 'bg-[#18191e] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                Grayscale
              </button>
              <button
                type="button"
                onClick={() => setEffects((prev) => ({ ...prev, invert: !prev.invert }))}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer border transition-colors ${
                  effects.invert
                    ? 'bg-white text-black border-white'
                    : 'bg-[#18191e] text-zinc-300 border-white/[0.08] hover:bg-white/10'
                }`}
              >
                Invert
              </button>
            </div>
          )}

          {/* Window Capture Source Picker Modal */}
          {showWindowPicker && (
            <div className="p-3.5 border-b border-white/[0.08] bg-[#111216] space-y-2.5 max-h-56 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Select Window or Screen to Capture
                </span>
                <button
                  type="button"
                  onClick={() => setShowWindowPicker(false)}
                  className="px-2 py-0.5 rounded-full bg-[#18191e] text-[10px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              {windowSources.length === 0 ? (
                <div className="text-[10px] text-zinc-400 py-2">
                  No external windows detected. Use Screen capture or paste an image (Ctrl+V).
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  {windowSources.map((src) => (
                    <div
                      key={src.id}
                      onClick={() => {
                        setAnnotations([]);
                        loadBaseImageFromDataUrl(src.dataUrl, true);
                        setShowWindowPicker(false);
                        playHapticSound('launch');
                        flashStatus(`Captured ${src.name}`);
                      }}
                      className="p-1.5 rounded-xl border border-white/[0.08] bg-[#16171d] hover:border-white/30 cursor-pointer space-y-1.5 transition-colors"
                    >
                      <img
                        src={src.dataUrl}
                        alt={src.name}
                        className="w-full h-16 object-cover rounded-lg"
                      />
                      <div className="text-[10px] font-medium text-zinc-200 truncate px-0.5">
                        {src.name}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Status Bar */}
          {statusMsg && (
            <div className="flex items-center justify-between px-3.5 py-1.5 bg-emerald-500/15 border-b border-emerald-500/25 text-emerald-300 text-[10px] font-medium shrink-0">
              <div className="flex items-center gap-1.5 truncate">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{statusMsg}</span>
              </div>
              {lastSavedPath && (
                <button
                  type="button"
                  onClick={() => void revealInExplorer(lastSavedPath)}
                  className="underline font-semibold cursor-pointer ml-2"
                >
                  Reveal in Explorer
                </button>
              )}
            </div>
          )}

          {/* Main Interactive Studio Canvas Viewport */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                  const res = ev.target?.result as string;
                  if (res) {
                    setAnnotations([]);
                    loadBaseImageFromDataUrl(res, true);
                    playHapticSound('drop');
                  }
                };
                reader.readAsDataURL(file);
              }
            }}
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '16px 16px',
            }}
            className="relative flex-1 overflow-auto p-4 flex items-center justify-center bg-[#07080a]"
          >
            <canvas
              ref={canvasRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className="max-w-full max-h-full object-contain rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.75)] border border-white/[0.1] cursor-crosshair"
            />
            <span className="pointer-events-none absolute bottom-2.5 right-3 px-2.5 py-0.5 rounded-full bg-[#121316]/90 border border-white/[0.06] text-[9px] font-mono text-zinc-500">
              Ctrl+V paste or drop image
            </span>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};

export default ScreenshotExtension;
