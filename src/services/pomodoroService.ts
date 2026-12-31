import { useState, useEffect, useCallback, useRef } from 'react';
import { playHapticSound } from './electronService';

export interface PomodoroSharedState {
  mode: 'focus' | 'break';
  focusMinutes: number;
  breakMinutes: number;
  secondsLeft: number;
  isRunning: boolean;
  targetEndTime: number | null;
}

const STORAGE_KEY = 'quickapps_pomodoro_sync_v1';
const SYNC_EVENT = 'quickapps:pomodoro-sync';

export function getSharedPomodoro(): PomodoroSharedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: PomodoroSharedState = JSON.parse(raw);
      if (parsed.isRunning && parsed.targetEndTime) {
        const remaining = Math.max(0, Math.round((parsed.targetEndTime - Date.now()) / 1000));
        parsed.secondsLeft = remaining;
        if (remaining <= 0) {
          parsed.isRunning = false;
          parsed.targetEndTime = null;
        }
      }
      return parsed;
    }
  } catch {}
  return {
    mode: 'focus',
    focusMinutes: 25,
    breakMinutes: 5,
    secondsLeft: 25 * 60,
    isRunning: false,
    targetEndTime: null,
  };
}

export function saveSharedPomodoro(state: PomodoroSharedState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: state }));
  } catch {}
}

export function useSharedPomodoro() {
  const [pomo, setPomo] = useState<PomodoroSharedState>(() => getSharedPomodoro());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const updateState = useCallback((next: PomodoroSharedState) => {
    setPomo(next);
    saveSharedPomodoro(next);
  }, []);

  // Listen to cross-window or inter-component sync
  useEffect(() => {
    const handleSync = (e: Event) => {
      if ((e as CustomEvent).detail) {
        setPomo((e as CustomEvent).detail);
      } else {
        setPomo(getSharedPomodoro());
      }
    };

    window.addEventListener(SYNC_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(SYNC_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Ticker for running timer
  useEffect(() => {
    if (pomo.isRunning) {
      timerRef.current = setInterval(() => {
        setPomo((prev) => {
          if (!prev.isRunning) return prev;
          if (prev.targetEndTime) {
            const rem = Math.max(0, Math.round((prev.targetEndTime - Date.now()) / 1000));
            if (rem <= 0) {
              playHapticSound('launch');
              const nextMode = prev.mode === 'focus' ? 'break' : 'focus';
              const nextMins = nextMode === 'focus' ? prev.focusMinutes : prev.breakMinutes;
              const completed: PomodoroSharedState = {
                ...prev,
                mode: nextMode,
                secondsLeft: nextMins * 60,
                isRunning: false,
                targetEndTime: null,
              };
              saveSharedPomodoro(completed);
              return completed;
            }
            return { ...prev, secondsLeft: rem };
          }
          if (prev.secondsLeft <= 1) {
            playHapticSound('launch');
            const nextMode = prev.mode === 'focus' ? 'break' : 'focus';
            const nextMins = nextMode === 'focus' ? prev.focusMinutes : prev.breakMinutes;
            const completed: PomodoroSharedState = {
              ...prev,
              mode: nextMode,
              secondsLeft: nextMins * 60,
              isRunning: false,
              targetEndTime: null,
            };
            saveSharedPomodoro(completed);
            return completed;
          }
          return { ...prev, secondsLeft: prev.secondsLeft - 1 };
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [pomo.isRunning]);

  const toggleRunning = useCallback(() => {
    playHapticSound('click');
    setPomo((prev) => {
      const willRun = !prev.isRunning;
      const targetEndTime = willRun ? Date.now() + prev.secondsLeft * 1000 : null;
      const next: PomodoroSharedState = {
        ...prev,
        isRunning: willRun,
        targetEndTime,
      };
      saveSharedPomodoro(next);
      return next;
    });
  }, []);

  const switchMode = useCallback((newMode: 'focus' | 'break') => {
    playHapticSound('click');
    setPomo((prev) => {
      const mins = newMode === 'focus' ? prev.focusMinutes : prev.breakMinutes;
      const next: PomodoroSharedState = {
        ...prev,
        mode: newMode,
        secondsLeft: mins * 60,
        isRunning: false,
        targetEndTime: null,
      };
      saveSharedPomodoro(next);
      return next;
    });
  }, []);

  const resetTimer = useCallback(() => {
    playHapticSound('click');
    setPomo((prev) => {
      const mins = prev.mode === 'focus' ? prev.focusMinutes : prev.breakMinutes;
      const next: PomodoroSharedState = {
        ...prev,
        secondsLeft: mins * 60,
        isRunning: false,
        targetEndTime: null,
      };
      saveSharedPomodoro(next);
      return next;
    });
  }, []);

  const setCustomMinutes = useCallback((mins: number) => {
    playHapticSound('click');
    setPomo((prev) => {
      const next: PomodoroSharedState = {
        ...prev,
        focusMinutes: mins,
        secondsLeft: prev.mode === 'focus' ? mins * 60 : prev.secondsLeft,
        isRunning: false,
        targetEndTime: null,
      };
      saveSharedPomodoro(next);
      return next;
    });
  }, []);

  return {
    ...pomo,
    toggleRunning,
    switchMode,
    resetTimer,
    setCustomMinutes,
  };
}
