export interface TeleprompterScript {
  id: string;
  title: string;
  content: string;
  speed: number;
  fontSize: number;
  mirror: boolean;
  updatedAt: number;
}

export const TELEPROMPTER_STORAGE_KEY = 'quickapps_teleprompter_v1';

export const DEFAULT_TELEPROMPTER_SCRIPTS: TeleprompterScript[] = [
  {
    id: 'script-1',
    title: 'Product Pitch',
    content: `Welcome to quickapps.

A lightweight desktop edge launcher designed for speed, simplicity, and flow.

Access all your apps, websites, files, and extensions seamlessly right from your screen edge or top dynamic island.

Take notes in seconds, track your focus with Pomodoro, search files instantly, and never break your momentum.

Ready to supercharge your workflow? Let's dive in.`,
    speed: 2,
    fontSize: 28,
    mirror: false,
    updatedAt: Date.now(),
  },
  {
    id: 'script-2',
    title: 'Meeting Notes & Key Points',
    content: `1. Review last week's release metrics and performance.
2. Outline key feature milestones for the upcoming sprint.
3. Discuss user feedback on UI responsiveness and animations.
4. Align on deployment schedule and next steps.`,
    speed: 1.5,
    fontSize: 26,
    mirror: false,
    updatedAt: Date.now() - 86400000,
  },
];

export function getStoredTeleprompterScripts(): TeleprompterScript[] {
  try {
    const raw = localStorage.getItem(TELEPROMPTER_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_TELEPROMPTER_SCRIPTS;
}

export function saveStoredTeleprompterScripts(scripts: TeleprompterScript[]) {
  try {
    localStorage.setItem(TELEPROMPTER_STORAGE_KEY, JSON.stringify(scripts));
    window.dispatchEvent(new Event('quickapps:teleprompter-sync'));
  } catch {}
}
