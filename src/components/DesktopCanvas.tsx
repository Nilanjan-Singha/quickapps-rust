import React, { useState, useEffect } from 'react';
import {
  Code,
  Terminal,
  Globe,
  FolderGit2,
  FileText,
  Sparkles,
  Command,
  Play,
  Layers,
  ArrowRight,
  GripHorizontal,
} from 'lucide-react';
import { ShortcutItem } from '../types';

interface DesktopCanvasProps {
  onTriggerEdgeHover: () => void;
  onLaunchDemo: (item: ShortcutItem) => void;
  edgePosition: 'left' | 'right';
  isSidebarOpen: boolean;
  onDropShortcut: (data: { text: string; category?: any }) => void;
}

export const DesktopCanvas: React.FC<DesktopCanvasProps> = ({
  onTriggerEdgeHover,
  onLaunchDemo,
  edgePosition,
  isSidebarOpen,
  onDropShortcut,
}) => {
  const [timeStr, setTimeStr] = useState('');
  const [dateStr, setDateStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
      setDateStr(
        now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden flex flex-col justify-between p-6 sm:p-10 select-none bg-slate-950 text-zinc-100">
      {/* Background ambient lighting */}
      <div className="absolute top-[-10%] left-[20%] w-[500px] h-[500px] rounded-full bg-sky-600/10 blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[20%] w-[500px] h-[500px] rounded-full bg-indigo-600/10 blur-[140px] pointer-events-none" />

      {/* Screen Edge Hover Sensors for Left and Right edges */}
      <div
        onMouseEnter={onTriggerEdgeHover}
        className={`absolute top-0 bottom-0 z-30 transition-all ${
          edgePosition === 'left' ? 'left-0' : 'right-0'
        } ${isSidebarOpen ? 'w-0' : 'w-4 hover:w-6 cursor-pointer group'}`}
        title={`Hover to reveal quickapps on ${edgePosition} edge`}
      >
        <div
          className={`h-full w-1 transition-all ${
            edgePosition === 'left' ? 'mr-auto' : 'ml-auto'
          } bg-zinc-700/30 group-hover:bg-zinc-200 group-hover:shadow-[0_0_16px_rgba(255,255,255,0.4)]`}
        />
      </div>

      {/* Desktop Top Menu Bar Simulation */}
      <div className="flex items-center justify-between z-10 text-xs text-zinc-400">
        <div className="flex items-center gap-4">
          <div className="font-semibold text-zinc-200 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-zinc-300 inline-block" />
            <span>Developer Workspace</span>
          </div>
          <span className="hidden sm:inline text-zinc-600">|</span>
          <span className="hidden sm:inline text-zinc-400">quickapps Background Daemon: Active</span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
          <span>{dateStr}</span>
          <span className="text-zinc-200 font-bold">{timeStr}</span>
        </div>
      </div>

      {/* Workspace Center Display */}
      <div className="my-auto z-10 max-w-2xl mx-auto w-full text-center space-y-6">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-2">
            quickapps
          </h1>
          <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
            Ultra-lightweight edge sidebar with glassmorphic cards, modular sidedock extensions, global shortcuts, and drag-and-drop.
          </p>
        </div>

        {/* Quick tactile interaction hints */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
          <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-white/5 backdrop-blur-md">
            <div className="text-xs font-semibold text-sky-400 mb-1 flex items-center gap-1.5">
              <span>01. Edge Hover</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-normal">
              Hover mouse over the <span className="text-zinc-200 font-medium">{edgePosition} screen edge</span> to slide out the sidebar.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-white/5 backdrop-blur-md">
            <div className="text-xs font-semibold text-purple-400 mb-1 flex items-center gap-1.5">
              <span>02. Global Hotkey</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-normal">
              Press <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono text-[10px]">Alt + E</kbd> to toggle the sidebar immediately.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-white/5 backdrop-blur-md">
            <div className="text-xs font-semibold text-emerald-400 mb-1 flex items-center gap-1.5">
              <span>03. Drag & Drop</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-normal">
              Drag test items below or reorder cards seamlessly inside the sidebar.
            </p>
          </div>
        </div>

        {/* Tactile Draggable Test Chips: Allows testing Drag-and-Drop immediately! */}
        <div className="p-4 rounded-2xl bg-zinc-900/40 border border-white/5 backdrop-blur-sm">
          <div className="text-[11px] font-medium text-zinc-400 mb-2.5 flex items-center justify-center gap-1.5">
            <GripHorizontal className="w-3.5 h-3.5" />
            <span>Test Drag-and-Drop: Drag any card below into the quickapps sidebar</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', 'https://news.ycombinator.com');
                e.dataTransfer.setData('text/uri-list', 'https://news.ycombinator.com');
              }}
              className="cursor-grab active:cursor-grabbing px-3 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shadow-sm transition-all hover:scale-105"
            >
              <Globe className="w-3.5 h-3.5 text-amber-400" />
              <span>Hacker News (URL)</span>
            </div>

            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', 'docker-compose up -d');
              }}
              className="cursor-grab active:cursor-grabbing px-3 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shadow-sm transition-all hover:scale-105"
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span>Docker Compose (App)</span>
            </div>

            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', '~/Desktop/Project_Spec.pdf');
              }}
              className="cursor-grab active:cursor-grabbing px-3 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shadow-sm transition-all hover:scale-105"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400" />
              <span>Project_Spec.pdf (Desktop File)</span>
            </div>

            <div
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', '~/Desktop/Client_Assets');
              }}
              className="cursor-grab active:cursor-grabbing px-3 py-1.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shadow-sm transition-all hover:scale-105"
            >
              <FolderGit2 className="w-3.5 h-3.5 text-amber-400" />
              <span>~/Desktop/Client_Assets (Folder)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom status indicator */}
      <div className="flex items-center justify-between z-10 text-[11px] text-zinc-400 font-mono">
        <div>
          <span>Electron-ready build</span> · <span>Zero unnecessary dependencies</span>
        </div>
        <div className="flex items-center gap-2">
          <span>Active Edge:</span>
          <span className="text-zinc-200 capitalize font-bold">{edgePosition}</span>
        </div>
      </div>
    </div>
  );
};
