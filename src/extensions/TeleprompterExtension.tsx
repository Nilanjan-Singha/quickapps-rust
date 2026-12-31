import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  FlipHorizontal,
  Type,
  Gauge,
  FileText,
  Plus,
  Trash2,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';
import {
  TeleprompterScript,
  TELEPROMPTER_STORAGE_KEY,
  DEFAULT_TELEPROMPTER_SCRIPTS,
  getStoredTeleprompterScripts,
  saveStoredTeleprompterScripts,
} from '../services/teleprompterService';

export {
  type TeleprompterScript,
  TELEPROMPTER_STORAGE_KEY,
  DEFAULT_TELEPROMPTER_SCRIPTS,
  getStoredTeleprompterScripts,
  saveStoredTeleprompterScripts,
};

export const TeleprompterExtension: React.FC<ExtensionComponentProps> = ({ onBack }) => {
  const [scripts, setScripts] = useState<TeleprompterScript[]>(() => getStoredTeleprompterScripts());
  const [activeScriptId, setActiveScriptId] = useState<string>(scripts[0]?.id || 'script-1');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [speed, setSpeed] = useState<number>(scripts[0]?.speed || 2);
  const [fontSize, setFontSize] = useState<number>(scripts[0]?.fontSize || 28);
  const [isMirrored, setIsMirrored] = useState<boolean>(scripts[0]?.mirror || false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const activeScript = scripts.find((s) => s.id === activeScriptId) || scripts[0];

  // Auto-scroll loop
  const scrollStep = useCallback(() => {
    if (!scrollContainerRef.current) return;
    const el = scrollContainerRef.current;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
      setIsPlaying(false);
      return;
    }
    // Scroll increment based on speed setting
    el.scrollTop += speed * 0.7;
    animFrameRef.current = requestAnimationFrame(scrollStep);
  }, [speed]);

  useEffect(() => {
    if (isPlaying) {
      animFrameRef.current = requestAnimationFrame(scrollStep);
    } else if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, scrollStep]);

  // Spacebar toggle play/pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleUpdateActiveScript = (updatedContent: string) => {
    const updated = scripts.map((s) =>
      s.id === activeScriptId ? { ...s, content: updatedContent, updatedAt: Date.now() } : s
    );
    setScripts(updated);
    saveStoredTeleprompterScripts(updated);
  };

  const handleResetScroll = () => {
    playHapticSound('click');
    setIsPlaying(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleCreateNewScript = () => {
    playHapticSound('launch');
    const newScript: TeleprompterScript = {
      id: `script-${Date.now()}`,
      title: 'New Script',
      content: 'Write your speech or notes here...',
      speed: 2,
      fontSize: 28,
      mirror: false,
      updatedAt: Date.now(),
    };
    const updated = [newScript, ...scripts];
    setScripts(updated);
    setActiveScriptId(newScript.id);
    setIsEditing(true);
    saveStoredTeleprompterScripts(updated);
  };

  const handleDeleteScript = (id: string) => {
    if (scripts.length <= 1) return;
    playHapticSound('click');
    const updated = scripts.filter((s) => s.id !== id);
    setScripts(updated);
    setActiveScriptId(updated[0].id);
    saveStoredTeleprompterScripts(updated);
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-white select-none overflow-hidden font-sans">
      {/* Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.08] shrink-0 bg-black/40">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Back to Extensions"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-white tracking-wide truncate">Teleprompter</span>
        </div>

        {/* Script Selector */}
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={activeScriptId}
            onChange={(e) => {
              setActiveScriptId(e.target.value);
              setIsPlaying(false);
              if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
            }}
            className="bg-white/[0.06] border border-white/10 rounded-lg text-[11px] text-zinc-200 px-2 py-1 outline-none max-w-[140px] truncate"
          >
            {scripts.map((s) => (
              <option key={s.id} value={s.id} className="bg-zinc-900 text-white">
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateNewScript}
            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            title="New Script"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
              isEditing
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-white/[0.06] border-white/10 text-zinc-300 hover:text-white'
            }`}
          >
            {isEditing ? 'Done' : 'Edit'}
          </button>
        </div>
      </div>

      {/* Prompter Controls Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.06] bg-black/20 text-xs shrink-0">
        {/* Play/Pause & Reset */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              playHapticSound('click');
              setIsPlaying((prev) => !prev);
            }}
            className="flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs cursor-pointer active:scale-95 transition-all shadow"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pause' : 'Start'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetScroll}
            className="p-1.5 rounded-full bg-white/[0.06] hover:bg-white/15 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            title="Rewind to Top"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Speed Controls */}
        <div className="flex items-center gap-1 text-[11px] font-mono text-zinc-400">
          <Gauge className="w-3.5 h-3.5 text-zinc-400" />
          {[1, 1.5, 2, 3].map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSpeed(spd)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                speed === spd
                  ? 'bg-white/20 text-white font-bold'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        {/* Font Size & Mirror Mode */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 text-zinc-400 text-[11px]">
            <Type className="w-3.5 h-3.5" />
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.max(18, f - 2))}
              className="px-1 text-zinc-400 hover:text-white"
            >
              -
            </button>
            <span className="font-mono text-[10px] text-zinc-200">{fontSize}</span>
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.min(48, f + 2))}
              className="px-1 text-zinc-400 hover:text-white"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsMirrored((m) => !m)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              isMirrored
                ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                : 'bg-white/[0.06] border-white/10 text-zinc-400 hover:text-white'
            }`}
            title="Mirror Mode (Horizontal Flip)"
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Prompter Text Display or Editor */}
      <div className="relative flex-1 min-h-0 bg-black overflow-hidden flex flex-col items-center">
        {/* Reading Guide Line Overlay */}
        <div className="pointer-events-none absolute top-1/3 left-0 right-0 h-16 border-y border-amber-400/25 bg-amber-400/[0.03] z-10" />

        {isEditing ? (
          <textarea
            value={activeScript?.content || ''}
            onChange={(e) => handleUpdateActiveScript(e.target.value)}
            placeholder="Type or paste your speech text here..."
            className="w-full h-full p-4 bg-transparent text-zinc-100 font-sans text-base outline-none resize-none leading-relaxed"
          />
        ) : (
          <div
            ref={scrollContainerRef}
            style={{
              fontSize: `${fontSize}px`,
              transform: isMirrored ? 'scaleX(-1)' : 'none',
            }}
            className="w-full h-full overflow-y-auto px-6 py-28 text-center text-zinc-100 font-semibold leading-relaxed tracking-wide select-none scroll-smooth custom-scrollbar"
          >
            {activeScript?.content.split('\n\n').map((paragraph, idx) => (
              <p key={idx} className="mb-8 max-w-xl mx-auto">
                {paragraph}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TeleprompterExtension;
