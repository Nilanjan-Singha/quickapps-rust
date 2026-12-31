import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  Plus,
  Monitor,
  Trash2,
  RotateCw,
  Sun,
  Moon,
  Check,
  Sparkles,
  Clock,
  Play,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { ExtensionComponentProps } from './types';
import { playHapticSound } from '../services/electronService';

interface Wall {
  path: string;
  name: string;
}

type Mode = 'manual' | 'daynight' | 'rotate';

const KEY = 'quickapps_ext_wallpapers_v1';
const LAST_DIR_KEY = KEY + '_lastDir';
const DAY_KEY = KEY + '_day';
const NIGHT_KEY = KEY + '_night';

function isDayTime(): boolean {
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18; // 6:00 AM to 6:00 PM is Day
}

export const WallpapersExtension: React.FC<ExtensionComponentProps> = ({
  onBack,
  isCentered = false,
  onNotify,
}) => {
  const [walls, setWalls] = useState<Wall[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [mode, setMode] = useState<Mode>(
    () => (localStorage.getItem(KEY + '_mode') as Mode) || 'manual'
  );
  const [intervalMinutes, setIntervalMinutes] = useState<number>(() =>
    Number(localStorage.getItem(KEY + '_interval') || 30)
  );
  const [currentApplied, setCurrentApplied] = useState<string>(
    () => localStorage.getItem(KEY + '_current') || ''
  );
  const [dayWall, setDayWall] = useState<string>(
    () => localStorage.getItem(DAY_KEY) || ''
  );
  const [nightWall, setNightWall] = useState<string>(
    () => localStorage.getItem(NIGHT_KEY) || ''
  );

  const [selectedWallPath, setSelectedWallPath] = useState<string>(() => currentApplied);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(walls)), [walls]);
  useEffect(() => localStorage.setItem(KEY + '_mode', mode), [mode]);
  useEffect(() => localStorage.setItem(KEY + '_interval', String(intervalMinutes)), [intervalMinutes]);
  useEffect(() => localStorage.setItem(KEY + '_current', currentApplied), [currentApplied]);
  useEffect(() => localStorage.setItem(DAY_KEY, dayWall), [dayWall]);
  useEffect(() => localStorage.setItem(NIGHT_KEY, nightWall), [nightWall]);

  // Load image thumbnails as safe data URLs
  useEffect(() => {
    walls.forEach(async (wall) => {
      if (previews[wall.path] || !window.electronAPI?.readBinaryFile) return;
      try {
        const bytes = await window.electronAPI.readBinaryFile(wall.path);
        if (!bytes) return;
        const raw = new Uint8Array(bytes);
        let binary = '';
        for (let i = 0; i < raw.length; i += 0x8000) {
          binary += String.fromCharCode(...raw.subarray(i, i + 0x8000));
        }
        const ext = wall.path.split('.').pop()?.toLowerCase();
        const mime =
          ext === 'png'
            ? 'image/png'
            : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'webp'
            ? 'image/webp'
            : 'image/bmp';
        setPreviews((prev) =>
          prev[wall.path] ? prev : { ...prev, [wall.path]: `data:${mime};base64,${btoa(binary)}` }
        );
      } catch {}
    });
  }, [walls, previews]);

  const addWallpapers = async () => {
    const lastDir = localStorage.getItem(LAST_DIR_KEY) || undefined;
    const res = await window.electronAPI?.selectFile?.({
      title: 'Choose wallpaper images',
      defaultPath: lastDir,
      multiple: true,
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp'] }],
    });

    if (res && !res.canceled && res.filePaths.length) {
      const next = res.filePaths.map((p) => ({
        path: p,
        name: p.split(/[\\/]/).pop() || p,
      }));
      setWalls((prev) => {
        const seen = new Set(prev.map((x) => x.path.toLowerCase()));
        return [...prev, ...next.filter((x) => !seen.has(x.path.toLowerCase()))];
      });

      const match = res.filePaths[0].match(/^(.*)[\\/][^\\/]+$/);
      if (match) localStorage.setItem(LAST_DIR_KEY, match[1]);

      // If day or night wall are not set, default them
      if (!dayWall && next[0]) setDayWall(next[0].path);
      if (!nightWall && (next[1] || next[0])) setNightWall((next[1] || next[0]).path);

      playHapticSound('click');
    }
  };

  const applyWallpaper = useCallback(
    async (filePath: string, label?: string) => {
      if (!filePath) return;
      setIsApplying(true);
      try {
        const res = await window.electronAPI?.setWallpaper?.(filePath);
        if (res?.success) {
          setCurrentApplied(filePath);
          setSelectedWallPath(filePath);
          playHapticSound('launch');
          const msg = label ? `Applied: ${label}` : 'Wallpaper changed!';
          setStatusMsg(msg);
          onNotify?.(msg, 'success');
        } else {
          const err = res?.error || 'Could not change wallpaper';
          setStatusMsg(err);
          onNotify?.(err, 'error');
        }
      } catch (err: any) {
        setStatusMsg(err?.message || 'Error setting wallpaper');
      } finally {
        setIsApplying(false);
        setTimeout(() => setStatusMsg(''), 3000);
      }
    },
    [onNotify]
  );

  // Apply Changes based on currently selected mode
  const handleApplyChanges = async () => {
    if (walls.length === 0) {
      setStatusMsg('Please add wallpapers first.');
      return;
    }

    if (mode === 'daynight') {
      const isDay = isDayTime();
      const targetPath = isDay
        ? dayWall || walls[0]?.path
        : nightWall || walls[1]?.path || walls[0]?.path;
      if (targetPath) {
        await applyWallpaper(
          targetPath,
          isDay ? 'Day Mode Wallpaper (☀️)' : 'Night Mode Wallpaper (🌙)'
        );
      }
    } else if (mode === 'rotate') {
      const idx = walls.findIndex((w) => w.path === currentApplied);
      const nextWall = walls[(idx + 1) % walls.length];
      if (nextWall) {
        await applyWallpaper(nextWall.path, 'Rotated Wallpaper');
      }
    } else {
      // Manual / Fixed mode
      const target =
        walls.find((w) => w.path === selectedWallPath) ||
        walls.find((w) => w.path === currentApplied) ||
        walls[0];
      if (target) {
        await applyWallpaper(target.path, 'Fixed Wallpaper');
      }
    }
  };

  // Day & Night automatic background routine: switches wallpaper when day transitions to night or vice-versa
  useEffect(() => {
    if (mode !== 'daynight' || walls.length === 0) return;

    const checkAndApplyDayNight = () => {
      const isDay = isDayTime();
      const expected = isDay
        ? dayWall || walls[0]?.path
        : nightWall || walls[1]?.path || walls[0]?.path;

      if (expected && expected !== currentApplied) {
        void applyWallpaper(
          expected,
          isDay ? 'Day Mode Transition (☀️)' : 'Night Mode Transition (🌙)'
        );
      }
    };

    checkAndApplyDayNight();
    const timer = setInterval(checkAndApplyDayNight, 60000); // Check every minute
    return () => clearInterval(timer);
  }, [mode, dayWall, nightWall, walls, currentApplied, applyWallpaper]);

  // Rotate automatic background routine
  useEffect(() => {
    if (mode !== 'rotate' || walls.length <= 1) return;

    const timer = setInterval(() => {
      setWalls((curWalls) => {
        if (!curWalls.length) return curWalls;
        const curIdx = curWalls.findIndex((w) => w.path === currentApplied);
        const next = curWalls[(curIdx + 1) % curWalls.length];
        if (next) {
          void applyWallpaper(next.path, 'Auto Rotate');
        }
        return curWalls;
      });
    }, intervalMinutes * 60000);

    return () => clearInterval(timer);
  }, [mode, intervalMinutes, walls.length, currentApplied, applyWallpaper]);

  const modes = [
    { id: 'manual' as Mode, label: 'Fixed Mode', icon: Monitor },
    { id: 'daynight' as Mode, label: 'Day / Night', icon: Sun },
    { id: 'rotate' as Mode, label: 'Rotate Mode', icon: RotateCw },
  ];

  const isDay = isDayTime();

  return (
    <div className="flex flex-col h-full overflow-hidden text-xs select-none">
      {/* Top Navbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.06] shrink-0 whitespace-nowrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            title="Back to Extensions"
            onClick={onBack}
            className="ed-icon-btn"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <div className="w-5 h-5 rounded-md bg-white/[0.08] border border-white/10 flex items-center justify-center shrink-0">
            <ImageIcon className="w-3 h-3 text-white" />
          </div>
          <span className="font-bold text-xs truncate text-white">Wallpaper Studio</span>
        </div>

        <button
          type="button"
          title="Add wallpaper image files"
          onClick={() => void addWallpapers()}
          className="ed-icon-btn !text-white hover:!bg-white/15"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5 space-y-2">
        {/* Mode Selector Segmented Tabs */}
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-black/40 border border-white/10">
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  playHapticSound('click');
                }}
                className={`py-1.5 rounded-lg flex flex-col items-center gap-1 text-[10px] font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-black font-bold shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <m.icon className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode Options & Status Banner */}
        {mode === 'daynight' && (
          <div className="ed-card p-2.5 space-y-2 border-white/10 bg-[#141414]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-white flex items-center gap-1.5">
                {isDay ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-400" />}
                Day/Night Auto Switch
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-zinc-300">
                {isDay ? 'Currently Day (06:00 - 18:00)' : 'Currently Night (18:00 - 06:00)'}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 leading-relaxed">
              Mark any wallpaper below as <span className="text-amber-400 font-semibold">☀️ Day</span> and another as <span className="text-indigo-400 font-semibold">🌙 Night</span>. The desktop will automatically transition as the sun sets and rises.
            </p>
          </div>
        )}

        {mode === 'rotate' && (
          <div className="ed-card p-2.5 space-y-2 border-white/10 bg-[#141414]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                <RotateCw className="w-3.5 h-3.5 text-zinc-400" />
                Rotation Interval
              </span>
              <select
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-[10px] font-mono text-white outline-none cursor-pointer"
              >
                <option value={5}>Every 5 minutes</option>
                <option value={15}>Every 15 minutes</option>
                <option value={30}>Every 30 minutes</option>
                <option value={60}>Every 1 hour</option>
                <option value={360}>Every 6 hours</option>
                <option value={1440}>Every 24 hours</option>
              </select>
            </div>
          </div>
        )}

        {/* Master "Apply Wallpaper Changes" Action Button */}
        <button
          type="button"
          disabled={walls.length === 0 || isApplying}
          onClick={() => void handleApplyChanges()}
          className="w-full py-2 px-3 rounded-full bg-white text-black hover:bg-zinc-200 disabled:opacity-40 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
        >
          {isApplying ? (
            <>
              <RotateCw className="w-3.5 h-3.5 animate-spin" />
              <span>Applying Wallpaper...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {mode === 'daynight'
                  ? 'Apply Day / Night Wallpaper'
                  : mode === 'rotate'
                  ? 'Rotate to Next Wallpaper'
                  : 'Apply Selected Wallpaper'}
              </span>
            </>
          )}
        </button>

        {statusMsg && (
          <div className="text-[10px] text-center font-semibold text-white bg-white/10 border border-white/15 rounded-xl px-2.5 py-1.5 animate-fade-in">
            {statusMsg}
          </div>
        )}

        {/* Remove Confirmation Modal Banner */}
        {confirmDelete && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-rose-300 truncate">
              Remove this wallpaper from library?
            </span>
            <div className="flex gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-2 py-0.5 rounded-md text-[9px] text-zinc-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setWalls((v) => v.filter((w) => w.path !== confirmDelete));
                  if (dayWall === confirmDelete) setDayWall('');
                  if (nightWall === confirmDelete) setNightWall('');
                  setConfirmDelete(null);
                }}
                className="px-2 py-0.5 rounded-md bg-rose-500 text-white font-bold text-[9px]"
              >
                Remove
              </button>
            </div>
          </div>
        )}

        {/* Wallpapers Grid */}
        {walls.length === 0 ? (
          <button
            type="button"
            onClick={() => void addWallpapers()}
            className="w-full py-12 rounded-2xl border border-dashed border-white/15 text-zinc-400 hover:text-white hover:border-white/30 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Plus className="w-6 h-6 text-zinc-500" />
            <span className="text-xs font-semibold">Add Wallpaper Images</span>
            <span className="text-[10px] text-zinc-500">Supports JPG, PNG, WEBP, BMP</span>
          </button>
        ) : (
          <div className={isCentered ? 'grid grid-cols-3 gap-3 pt-1' : 'grid grid-cols-2 gap-2 pt-1'}>
            {walls.map((w) => {
              const isCurrent = currentApplied === w.path;
              const isSelected = selectedWallPath === w.path;
              const isDayAssigned = dayWall === w.path;
              const isNightAssigned = nightWall === w.path;

              return (
                <div
                  key={w.path}
                  onClick={() => {
                    setSelectedWallPath(w.path);
                    if (mode === 'manual') {
                      void applyWallpaper(w.path, 'Fixed Wallpaper');
                    }
                  }}
                  className={`group relative rounded-xl border overflow-hidden cursor-pointer transition-all ${
                    isCurrent
                      ? 'border-white ring-1 ring-white/40 shadow-sm'
                      : isSelected
                      ? 'border-white/50'
                      : 'border-white/10 hover:border-white/30 bg-[#141414]'
                  }`}
                >
                  {/* Image Preview */}
                  {previews[w.path] ? (
                    <img
                      src={previews[w.path]}
                      alt={w.name}
                      className={`w-full ${isCentered ? 'h-44' : 'h-20'} object-cover bg-zinc-900`}
                    />
                  ) : (
                    <div className={`${isCentered ? 'h-44' : 'h-20'} bg-zinc-900 flex items-center justify-center text-zinc-600`}>
                      <ImageIcon className="w-5 h-5" />
                    </div>
                  )}

                  {/* Active Wallpaper Badge */}
                  {isCurrent && (
                    <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-black/80 text-white text-[8px] font-bold uppercase tracking-wider flex items-center gap-1 border border-white/20">
                      <Check className="w-2.5 h-2.5 text-white" />
                      Applied
                    </div>
                  )}

                  {/* Delete Button */}
                  <button
                    type="button"
                    title="Remove from collection"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDelete(w.path);
                    }}
                    className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-zinc-400 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>

                  {/* Card Info & Day/Night Toggles */}
                  <div className="p-1.5 space-y-1 bg-[#141414]">
                    <div className="text-[10px] font-medium text-zinc-200 truncate font-mono">
                      {w.name}
                    </div>

                    {mode === 'daynight' ? (
                      <div className="flex items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDayWall(w.path);
                            playHapticSound('click');
                            if (isDayTime()) {
                              void applyWallpaper(w.path, 'Day Wallpaper (☀️)');
                            }
                          }}
                          className={`flex-1 py-1 rounded text-[9px] font-bold flex items-center justify-center gap-0.5 transition-all cursor-pointer ${
                            isDayAssigned
                              ? 'bg-amber-400 text-black shadow-xs'
                              : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Sun className="w-2.5 h-2.5" />
                          Day
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNightWall(w.path);
                            playHapticSound('click');
                            if (!isDayTime()) {
                              void applyWallpaper(w.path, 'Night Wallpaper (🌙)');
                            }
                          }}
                          className={`flex-1 py-1 rounded text-[9px] font-bold flex items-center justify-center gap-0.5 transition-all cursor-pointer ${
                            isNightAssigned
                              ? 'bg-indigo-500 text-white shadow-xs'
                              : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Moon className="w-2.5 h-2.5" />
                          Night
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-[9px] text-zinc-500">
                        <span>Click to apply</span>
                        {isSelected && <span className="text-white font-semibold">Selected</span>}
                      </div>
                    )}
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

export default WallpapersExtension;
