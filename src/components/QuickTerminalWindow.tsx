import React, { useState, useRef, useEffect } from 'react';
import { X, RotateCcw } from 'lucide-react';
import {
  controlQuickTerminalWindow,
  executeQuickTerminalCommand,
  playHapticSound,
} from '../services/electronService';

interface TerminalHistoryBlock {
  id: string;
  cwdDisplay: string;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

interface QuickTerminalWindowProps {
  embedded?: boolean;
}

function formatCwdShort(cwd: string): string {
  if (!cwd || cwd === '~') return '~';
  const normalized = cwd.replace(/\\/g, '/').replace(/\/$/, '');
  const parts = normalized.split('/');
  const last = parts[parts.length - 1] || '~';
  if (/^[a-zA-Z]:$/.test(last)) return `${last}/`;
  // Check if home directory
  if (parts.length === 3 && parts[1]?.toLowerCase() === 'users') {
    return '~';
  }
  return last;
}

export const QuickTerminalWindow: React.FC<QuickTerminalWindowProps> = ({
  embedded = false,
}) => {
  const [cwd, setCwd] = useState<string>('~');
  const [input, setInput] = useState<string>('');
  const [running, setRunning] = useState<boolean>(false);
  const [blocks, setBlocks] = useState<TerminalHistoryBlock[]>([]);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    // Resolve initial home directory on mount
    void executeQuickTerminalCommand({ command: '' }).then((res) => {
      if (res.cwd) setCwd(res.cwd);
    });
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [blocks, running]);

  const handleRunCommand = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setBlocks((prev) => [
        ...prev,
        {
          id: `term-${Date.now()}-${Math.random()}`,
          cwdDisplay: formatCwdShort(cwd),
          command: '',
          stdout: '',
          stderr: '',
          exitCode: 0,
          durationMs: 0,
        },
      ]);
      return;
    }

    if (trimmed === 'clear' || trimmed === 'cls') {
      setBlocks([]);
      setCmdHistory((prev) => [trimmed, ...prev.slice(0, 99)]);
      setHistoryCursor(-1);
      return;
    }

    if (trimmed === 'exit' && !embedded) {
      await controlQuickTerminalWindow('close');
      return;
    }

    const currentCwdDisplay = formatCwdShort(cwd);
    setCmdHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed).slice(0, 99)]);
    setHistoryCursor(-1);
    setRunning(true);

    try {
      const res = await executeQuickTerminalCommand({
        command: trimmed,
        cwd: cwd === '~' ? undefined : cwd,
      });

      if (res.cwd) {
        setCwd(res.cwd);
      }

      const showDoneFooter =
        res.exitCode === 0 &&
        res.durationMs >= 250 &&
        !/^(cd|ls|dir|pwd|echo)\b/i.test(trimmed);

      const stdoutWithDone =
        showDoneFooter && res.stdout
          ? `${res.stdout}\n✔ Done in ${(res.durationMs / 1000).toFixed(2)}s`
          : showDoneFooter
            ? `✔ Done in ${(res.durationMs / 1000).toFixed(2)}s`
            : res.stdout;

      setBlocks((prev) => [
        ...prev,
        {
          id: `term-${Date.now()}-${Math.random()}`,
          cwdDisplay: currentCwdDisplay,
          command: trimmed,
          stdout: stdoutWithDone,
          stderr: res.stderr,
          exitCode: res.exitCode,
          durationMs: res.durationMs,
        },
      ]);
    } catch (err: any) {
      setBlocks((prev) => [
        ...prev,
        {
          id: `term-${Date.now()}-${Math.random()}`,
          cwdDisplay: currentCwdDisplay,
          command: trimmed,
          stdout: '',
          stderr: err?.message || 'Command execution failed',
          exitCode: 1,
          durationMs: 0,
        },
      ]);
    } finally {
      setRunning(false);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (running) return;
      const toRun = input;
      setInput('');
      void handleRunCommand(toRun);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const nextIdx = Math.min(cmdHistory.length - 1, historyCursor + 1);
      setHistoryCursor(nextIdx);
      setInput(cmdHistory[nextIdx] || '');
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyCursor <= 0) {
        setHistoryCursor(-1);
        setInput('');
      } else {
        const nextIdx = historyCursor - 1;
        setHistoryCursor(nextIdx);
        setInput(cmdHistory[nextIdx] || '');
      }
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      setBlocks([]);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      setInput('');
      return;
    }
  };

  const renderOutputLine = (line: string, idx: number) => {
    const isSuccess =
      line.trim().startsWith('✔') ||
      line.trim().startsWith('✓') ||
      /\bDone in [\d.]+s\b/i.test(line);
    const isDim =
      line.trim().startsWith('yarn ') ||
      line.trim().startsWith('$ ') ||
      line.trim().startsWith('PS ');

    return (
      <div
        key={idx}
        className={`leading-[1.55] whitespace-pre-wrap break-all ${
          isSuccess
            ? 'text-[#22c55e] font-medium'
            : isDim
              ? 'text-[#908caa]'
              : 'text-[#e0def4]'
        }`}
      >
        {line}
      </div>
    );
  };

  const cwdLabel = formatCwdShort(cwd);

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      style={{
        backgroundColor: '#0c0b10',
        borderColor: '#26233a',
        fontFamily: "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace",
      }}
      className={`flex flex-col w-full h-full overflow-hidden border text-[13px] select-text ${
        embedded ? 'rounded-[18px]' : 'rounded-[14px] shadow-[0_24px_60px_rgba(0,0,0,0.85)]'
      }`}
    >
      {/* Top Bar with macOS Traffic Lights + Explicit Close (X) Button */}
      <div
        style={{ WebkitAppRegion: embedded ? 'no-drag' : 'drag' } as React.CSSProperties}
        className="flex items-center justify-between px-3.5 pt-2.5 pb-2 shrink-0 select-none border-b border-white/[0.04]"
      >
        <div
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          className="flex items-center gap-2 group"
        >
          <button
            type="button"
            title="Close Terminal"
            onClick={(e) => {
              e.stopPropagation();
              playHapticSound('click');
              if (embedded) {
                setBlocks([]);
              } else {
                void controlQuickTerminalWindow('close');
              }
            }}
            className="w-3.5 h-3.5 rounded-full bg-[#ff5f56] hover:brightness-110 transition-all cursor-pointer flex items-center justify-center text-[#4c0002]"
          >
            <X className="w-2.5 h-2.5 stroke-[3] opacity-80 group-hover:opacity-100" />
          </button>
          <button
            type="button"
            title="Minimize"
            onClick={(e) => {
              e.stopPropagation();
              playHapticSound('click');
              if (!embedded) void controlQuickTerminalWindow('minimize');
            }}
            className="w-3.5 h-3.5 rounded-full bg-[#ffbd2e] hover:brightness-110 transition-all cursor-pointer"
          />
          <button
            type="button"
            title="Maximize"
            onClick={(e) => {
              e.stopPropagation();
              playHapticSound('click');
              if (!embedded) void controlQuickTerminalWindow('maximize');
            }}
            className="w-3.5 h-3.5 rounded-full bg-[#27c93f] hover:brightness-110 transition-all cursor-pointer"
          />
        </div>

        <div className="text-[10px] text-[#908caa] font-mono truncate max-w-[58%]" title={cwd}>
          {cwd}
        </div>

        <div
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          className="flex items-center gap-1"
        >
          <button
            type="button"
            title="Clear output (Ctrl+L)"
            onClick={(e) => {
              e.stopPropagation();
              playHapticSound('click');
              setBlocks([]);
            }}
            className="w-6 h-6 rounded-md flex items-center justify-center text-[#6e6a86] hover:text-[#e0def4] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          {!embedded && (
            <button
              type="button"
              title="Close Terminal Window"
              onClick={(e) => {
                e.stopPropagation();
                playHapticSound('click');
                void controlQuickTerminalWindow('close');
              }}
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#908caa] hover:text-white hover:bg-[#ff5f56]/80 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Terminal Body */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 pb-4 pt-1 space-y-3 cursor-text"
      >
        {blocks.map((block) => (
          <div key={block.id} className="space-y-0.5">
            {/* Prompt Line: ▲ ~ command */}
            <div className="flex items-center gap-2 leading-[1.55]">
              <span
                className={
                  block.exitCode === 0 ? 'text-[#c4a7e7]' : 'text-[#eb6f92]'
                }
              >
                ▲
              </span>
              <span className="text-[#ebbcba] font-medium">{block.cwdDisplay}</span>
              <span className="text-white break-all">{block.command}</span>
            </div>

            {/* Stdout */}
            {block.stdout && (
              <div className="pl-0.5">
                {block.stdout.split('\n').map((line, i) => renderOutputLine(line, i))}
              </div>
            )}

            {/* Stderr */}
            {block.stderr && (
              <div className="pl-0.5 text-[#eb6f92] whitespace-pre-wrap break-all leading-[1.5]">
                {block.stderr}
              </div>
            )}
          </div>
        ))}

        {/* Active Prompt Line with Solid White Block Cursor */}
        <div className="flex items-center gap-2 leading-[1.55]">
          <span className="text-[#c4a7e7] shrink-0">▲</span>
          <span className="text-[#ebbcba] font-medium shrink-0">{cwdLabel}</span>
          <div className="relative flex-1 flex items-center min-w-0">
            <input
              ref={inputRef}
              type="text"
              value={input}
              disabled={running}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              className="w-full bg-transparent text-white caret-white focus:outline-none font-mono text-[13px]"
            />
            {!input && !running && (
              <span className="pointer-events-none absolute left-0 inline-block w-[8px] h-[16px] bg-[#e0def4] animate-pulse" />
            )}
            {running && (
              <span className="text-[11px] text-[#908caa] animate-pulse ml-2 shrink-0">
                running...
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
