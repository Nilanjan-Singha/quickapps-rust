import React, { lazy } from 'react';
import {
  Timer,
  CheckSquare,
  Users,
  Share2,
  Inbox,
  HardDrive,
  Palette,
  Image as ImageIcon,
  FileText,
  Compass,
  Mail,
  Camera,
  Globe,
  Cloud,
  CalendarDays,
  StickyNote,
  Cpu,
  PackageOpen,
  Image,
  CloudSun,
  Calculator,
  Bookmark,
  Archive,
  Clapperboard,
  Music2,
  Activity,
  Files,
  FolderOpen,
  Gauge,
  ScanText,
  Terminal,
  Clipboard,
  Link2,
  Zap,
  KeyRound,
  Eye,
  Bot,
  Film as FilmIcon,
  FlipHorizontal,
  Flame,
  PenTool,
  Video,
  LayoutGrid,
  Search,
  Download,
  BellRing,
} from 'lucide-react';
import { ExtensionId } from '../types';
import { ExtensionComponentProps, ExtensionMeta } from './types';

export const EXTENSION_COMPONENTS: Record<
  ExtensionId,
  React.LazyExoticComponent<React.FC<ExtensionComponentProps>>
> = {
  mail: lazy(() => import('./MailExtension')),
  calendar: lazy(() => import('./CalendarExtension')),
  drive: lazy(() => import('./DriveExtension')),
  screenshot: lazy(() => import('./ScreenshotExtension')),
  urlscreenshot: lazy(() => import('./UrlScreenshotExtension')),
  imageconverter: lazy(() => import('./ImageConverterExtension')),
  pdfconverter: lazy(() => import('./PdfConverterExtension')),
  fmhy: lazy(() => import('./FmhyExtension')),
  pinboard: lazy(() => import('./PinboardExtension')),
  spacehog: lazy(() => import('./SpaceHogExtension')),
  mooddrop: lazy(() => import('./MoodDropExtension')),
  pomodoro: lazy(() => import('./PomodoroExtension')),
  tasks: lazy(() => import('./TasksExtension')),
  contacts: lazy(() => import('./ContactsExtension')),
  quickshare: lazy(() => import('./QuickShareExtension')),
  quicknotes: lazy(() => import('./QuickNotesExtension')),
  systeminfo: lazy(() => import('./SystemInfoExtension')),
  winget: lazy(() => import('./WingetExtension')),
  wallpapers: lazy(() => import('./WallpapersExtension')),
  weather: lazy(() => import('./WeatherExtension')),
  quickcalc: lazy(() => import('./QuickCalcExtension')),
  bookmarks: lazy(() => import('./BookmarksExtension')),
  zipper: lazy(() => import('./ZipperExtension')),
  mediagrab: lazy(() => import('./MediaGrabExtension')),
  quickmusic: lazy(() => import('./QuickMusicExtension')),
  processfinder: lazy(() => import('./ProcessFinderExtension')),
  fileops: lazy(() => import('./FileOperationsExtension')),
  folderview: lazy(() => import('./FolderViewExtension')),
  speedtest: lazy(() => import('./SpeedtestExtension')),
  screenocr: lazy(() => import('./ScreenOcrExtension')),
  quickterminal: lazy(() => import('./QuickTerminalExtension')),
  clipboard: lazy(() => import('./ClipboardExtension')),
  urltools: lazy(() => import('./UrlToolsExtension')),
  everything: lazy(() => import('./EverythingExtension')),
  passwordmanager: lazy(() => import('./PasswordManagerExtension')),
  googlelens: lazy(() => import('./GoogleLensExtension')),
  quickai: lazy(() => import('./QuickAiExtension')),
  watchlist: lazy(() => import('./WatchlistExtension')),
  teleprompter: lazy(() => import('./TeleprompterExtension')),
  quickhabits: lazy(() => import('./QuickHabitsExtension')),
  ailimits: lazy(() => import('./AiLimitsExtension')),
  quickdownloads: lazy(() => import('./QuickDownloadsExtension')),
  quickwhiteboard: lazy(() => import('./QuickWhiteboardExtension')),
  screenrecorder: lazy(() => import('./ScreenRecorderExtension')),
  reminders: lazy(() => import('./RemindersExtension')),
  woxlauncher: lazy(() => import('./WoxLauncherExtension')),
  meetings: lazy(() => import('./MeetingsExtension')),
};

export const EXTENSIONS_CATALOG: ExtensionMeta[] = [
  {
    id: 'drive',
    title: 'Cloud Drives',
    shortTitle: 'Drive',
    accentColor: 'text-sky-400',
  },
  {
    id: 'mail',
    title: 'Mail',
    shortTitle: 'Mail',
    accentColor: 'text-red-500',
  },
  {
    id: 'calendar',
    title: 'Calendar',
    shortTitle: 'Calendar',
    accentColor: 'text-indigo-500',
  },
  {
    id: 'screenshot',
    title: 'Screenshot Studio',
    shortTitle: 'Capture',
    accentColor: 'text-emerald-400',
  },
  {
    id: 'urlscreenshot',
    title: 'urlscreenshot',
    shortTitle: 'URLShot',
    accentColor: 'text-violet-500',
  },
  {
    id: 'imageconverter',
    title: 'QuickImage',
    shortTitle: 'QuickImage',
    accentColor: 'text-cyan-500',
  },
  {
    id: 'pdfconverter',
    title: 'PDF Converter',
    shortTitle: 'PDF Tools',
    accentColor: 'text-orange-500',
  },
  {
    id: 'fmhy',
    title: 'FMHY Explorer',
    shortTitle: 'FMHY',
    accentColor: 'text-amber-400',
  },
  {
    id: 'pinboard',
    title: 'Pinboard',
    shortTitle: 'Pinboard',
    accentColor: 'text-indigo-500',
  },
  {
    id: 'spacehog',
    title: 'SpaceHog',
    shortTitle: 'SpaceHog',
    accentColor: 'text-rose-500',
  },
  {
    id: 'mooddrop',
    title: 'MoodDrop',
    shortTitle: 'MoodDrop',
    accentColor: 'text-pink-500',
  },
  {
    id: 'pomodoro',
    title: 'Pomodoro',
    shortTitle: 'Pomodoro',
    accentColor: 'text-amber-500',
  },
  {
    id: 'tasks',
    title: 'Tasks',
    shortTitle: 'Tasks',
    accentColor: 'text-emerald-500',
  },
  {
    id: 'contacts',
    title: 'Contacts',
    shortTitle: 'Contacts',
    accentColor: 'text-purple-500',
  },
  {
    id: 'quickshare',
    title: 'QuickShare',
    shortTitle: 'QuickShare',
    accentColor: 'text-sky-500',
  },
  { id: 'quicknotes', title: 'Quick Notes', shortTitle: 'Notes', accentColor: 'text-yellow-500' },
  { id: 'systeminfo', title: 'System Info', shortTitle: 'System', accentColor: 'text-cyan-500' },
  { id: 'winget', title: 'Winget Manager', shortTitle: 'Winget', accentColor: 'text-violet-500' },
  { id: 'wallpapers', title: 'Wallpaper Studio', shortTitle: 'Walls', accentColor: 'text-pink-500' },
  { id: 'weather', title: 'Weather', shortTitle: 'Weather', accentColor: 'text-sky-400' },
  { id: 'quickcalc', title: 'Quick Calc', shortTitle: 'Calc', accentColor: 'text-sky-400' },
  { id: 'bookmarks', title: 'Bookmarks', shortTitle: 'Links', accentColor: 'text-indigo-400' },
  { id: 'zipper', title: 'Zipper', shortTitle: 'ZIP', accentColor: 'text-violet-400' },
  { id: 'mediagrab', title: 'Media Grab', shortTitle: 'Media', accentColor: 'text-rose-400' },
  { id: 'quickmusic', title: 'QuickMusic', shortTitle: 'Music', accentColor: 'text-emerald-400' },
  { id: 'processfinder', title: 'Process Finder', shortTitle: 'Process', accentColor: 'text-amber-400' },
  { id: 'fileops', title: 'File Operations Studio', shortTitle: 'Files', accentColor: 'text-cyan-400' },
  { id: 'folderview', title: 'FolderView', shortTitle: 'Preview', accentColor: 'text-orange-400' },
  { id: 'speedtest', title: 'Speedtest', shortTitle: 'Speed', accentColor: 'text-cyan-400' },
  { id: 'screenocr', title: 'ScreenOCR', shortTitle: 'OCR', accentColor: 'text-emerald-400' },
  { id: 'quickterminal', title: 'QuickTerminal', shortTitle: 'Terminal', accentColor: 'text-fuchsia-400' },
  { id: 'clipboard', title: 'Clipboard', shortTitle: 'Clipboard', accentColor: 'text-amber-400' },
  { id: 'urltools', title: 'URL Tools', shortTitle: 'URLs', accentColor: 'text-cyan-400' },
  { id: 'everything', title: 'Everything Search', shortTitle: 'Everything', accentColor: 'text-orange-400' },
  { id: 'passwordmanager', title: 'Password Manager', shortTitle: 'Passwords', accentColor: 'text-violet-400' },
  { id: 'googlelens', title: 'Google Lens', shortTitle: 'Lens', accentColor: 'text-blue-400' },
  { id: 'quickai', title: 'Quicky AI', shortTitle: 'AI', accentColor: 'text-blue-400' },
  { id: 'watchlist', title: 'Watchlist', shortTitle: 'Watchlist', accentColor: 'text-rose-400' },
  { id: 'teleprompter', title: 'Teleprompter', shortTitle: 'Prompter', accentColor: 'text-amber-400' },
  { id: 'quickhabits', title: 'QuickHabits', shortTitle: 'Habits', accentColor: 'text-emerald-400' },
  { id: 'ailimits', title: 'AI Limits', shortTitle: 'AI Limits', accentColor: 'text-orange-400' },
  { id: 'quickdownloads', title: 'QuickDownloads', shortTitle: 'Downloads', accentColor: 'text-sky-400' },
  { id: 'quickwhiteboard', title: 'QuickWhiteboard', shortTitle: 'Whiteboard', accentColor: 'text-indigo-400' },
  { id: 'screenrecorder', title: 'ScreenRecorder', shortTitle: 'Record', accentColor: 'text-rose-400' },
  { id: 'reminders', title: 'Reminders', shortTitle: 'Reminders', accentColor: 'text-amber-400' },
  { id: 'woxlauncher', title: 'QuickLauncher', shortTitle: 'Launcher', accentColor: 'text-amber-400' },
  { id: 'meetings', title: 'Meeting Radar', shortTitle: 'Meetings', accentColor: 'text-emerald-400' },
];

export const ExtensionIcon: React.FC<{
  id: ExtensionId;
  className?: string;
}> = ({ id, className = 'w-4 h-4' }) => {
  switch (id) {
    case 'teleprompter':
      return <FlipHorizontal className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'calendar':
      return <CalendarDays className={className} />;
    case 'drive':
      return <Cloud className={className} />;
    case 'screenshot':
      return <Camera className={className} />;
    case 'urlscreenshot':
      return <Globe className={className} />;
    case 'imageconverter':
      return <ImageIcon className={className} />;
    case 'pdfconverter':
      return <FileText className={className} />;
    case 'fmhy':
      return <Compass className={className} />;
    case 'pinboard':
      return <Inbox className={className} />;
    case 'spacehog':
      return <HardDrive className={className} />;
    case 'mooddrop':
      return <Palette className={className} />;
    case 'pomodoro':
      return <Timer className={className} />;
    case 'tasks':
      return <CheckSquare className={className} />;
    case 'contacts':
      return <Users className={className} />;
    case 'quickshare':
      return <Share2 className={className} />;
    case 'quicknotes':
      return <StickyNote className={className} />;
    case 'systeminfo':
      return <Cpu className={className} />;
    case 'winget':
      return <PackageOpen className={className} />;
    case 'wallpapers':
      return <Image className={className} />;
    case 'weather':
      return <CloudSun className={className} />;
    case 'quickcalc':
      return <Calculator className={className} />;
    case 'bookmarks':
      return <Bookmark className={className} />;
    case 'zipper':
      return <Archive className={className} />;
    case 'mediagrab':
      return <Clapperboard className={className} />;
    case 'quickmusic':
      return <Music2 className={className} />;
    case 'processfinder':
      return <Activity className={className} />;
    case 'fileops':
      return <Files className={className} />;
    case 'folderview':
      return <FolderOpen className={className} />;
    case 'speedtest':
      return <Gauge className={className} />;
    case 'screenocr':
      return <ScanText className={className} />;
    case 'quickterminal':
      return <Terminal className={className} />;
    case 'clipboard':
      return <Clipboard className={className} />;
    case 'urltools':
      return <Link2 className={className} />;
    case 'everything':
      return <Zap className={className} />;
    case 'passwordmanager':
      return <KeyRound className={className} />;
    case 'googlelens':
      return <Eye className={className} />;
    case 'quickai':
      return <Bot className={className} />;
    case 'watchlist':
      return <FilmIcon className={className} />;
    case 'quickhabits':
      return <Flame className={className} />;
    case 'ailimits':
      return <Gauge className={className} />;
    case 'quickdownloads':
      return <Download className={className} />;
    case 'quickwhiteboard':
      return <PenTool className={className} />;
    case 'screenrecorder':
      return <Video className={className} />;
    case 'reminders':
      return <BellRing className={className} />;
    case 'woxlauncher':
      return <Search className={className} />;
    case 'meetings':
      return <CalendarDays className={className} />;
  }
};
