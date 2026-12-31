export type ShortcutCategory = 'apps' | 'websites' | 'files';

export type ExtensionId =
  | 'pomodoro'
  | 'tasks'
  | 'contacts'
  | 'quickshare'
  | 'pinboard'
  | 'spacehog'
  | 'mooddrop'
  | 'imageconverter'
  | 'pdfconverter'
  | 'fmhy'
  | 'mail'
  | 'calendar'
  | 'drive'
  | 'urlscreenshot'
  | 'screenshot'
  | 'quicknotes'
  | 'systeminfo'
  | 'winget'
  | 'wallpapers'
  | 'weather'
  | 'quickcalc'
  | 'bookmarks'
  | 'zipper'
  | 'mediagrab'
  | 'quickmusic'
  | 'processfinder'
  | 'fileops'
  | 'folderview'
  | 'speedtest'
  | 'screenocr'
  | 'quickterminal'
  | 'clipboard'
  | 'urltools'
  | 'everything'
  | 'passwordmanager'
  | 'googlelens'
  | 'quickai'
  | 'watchlist'
  | 'teleprompter'
  | 'quickhabits'
  | 'ailimits'
  | 'quickdownloads'
  | 'quickwhiteboard'
  | 'screenrecorder'
  | 'reminders'
  | 'woxlauncher'
  | 'meetings';

export type MailProvider = 'google' | 'microsoft' | 'proton';
export type CloudDriveProvider = 'gdrive' | 'onedrive';

export type CloudFileKind =
  | 'folder'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'pdf'
  | 'image'
  | 'video'
  | 'archive'
  | 'file';

export interface CloudDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  kind: CloudFileKind;
  size?: number;
  modifiedTime: string;
  webViewLink: string;
  accountId: string;
  accountEmail: string;
  provider: CloudDriveProvider;
  shared?: boolean;
}

export interface CloudDriveAccountSession {
  id: string;
  provider: CloudDriveProvider;
  email: string;
  name: string;
  partition: string;
  accessToken?: string;
  refreshToken?: string;
  lastSynced: number;
  files: CloudDriveFileItem[];
}

export interface DesktopCaptureSource {
  id: string;
  name: string;
  type: 'screen' | 'window';
  dataUrl: string;
}

export interface GmailMessageItem {
  id: string;
  title: string;
  summary: string;
  senderName: string;
  senderEmail: string;
  issuedAt: string;
  link: string;
  unread?: boolean;
}

export interface GmailAccountSession {
  id: string;
  provider?: MailProvider;
  email: string;
  name: string;
  partition: string;
  accessToken?: string;
  refreshToken?: string;
  unreadCount: number;
  lastSynced: number;
  messages: GmailMessageItem[];
}

export type ScreenshotProviderMode = 'auto' | 'scout' | 'base';

export interface ScreenshotCaptureRequest {
  url: string;
  fullPage?: boolean;
  provider?: ScreenshotProviderMode;
  scoutAccessKey?: string;
  scoutSecretKey?: string;
  baseApiKey?: string;
}

export interface ScreenshotCaptureResult {
  success: boolean;
  dataUrl?: string;
  usedProvider?: 'screenshotscout' | 'screenshotbase';
  failoverTriggered?: boolean;
  error?: string;
}

export interface NativeSharePayload {
  title?: string;
  text?: string;
  url?: string;
  filePath?: string;
  mode?: 'share-sheet' | 'nearby-settings' | 'clipboard-file' | 'explorer-select' | 'mailto';
}

export type ImageFormat = 'webp' | 'png' | 'jpeg' | 'avif' | 'tiff';

export interface ImageConvertRequest {
  paths: string[];
  format: ImageFormat;
  quality: number;
  width?: number;
  height?: number;
}

export interface ImageConvertResultItem {
  sourcePath: string;
  outputPath?: string;
  name: string;
  originalSize: number;
  convertedSize: number;
  success: boolean;
  error?: string;
}

export interface FmhyEntry {
  id: string;
  title: string;
  url: string;
  category: string;
  section?: string;
  subcategory?: string;
  description: string;
  starred: boolean;
  buzzwords: string[];
}

export interface PinboardItemMeta {
  path: string;
  name: string;
  parentDir: string;
  isDirectory: boolean;
  size: number;
  exists: boolean;
}

export interface PinboardMoveResultItem {
  source: string;
  destination: string;
  success: boolean;
  error?: string;
}

export interface SpaceHogFolderEntry {
  name: string;
  path: string;
  size: number;
  itemCount: number;
}

export interface SpaceHogFileEntry {
  name: string;
  path: string;
  parentDir: string;
  size: number;
  modifiedMs: number;
  isDuplicate: boolean;
  isOldInstaller: boolean;
}

export interface UtilityFileEntry {
  name: string;
  path: string;
  size: number;
  isDirectory: boolean;
}

export type UtilityRenameMode = 'replace' | 'numbered' | 'pattern';
export type UtilityFileOperation = 'copy' | 'move' | 'rename' | 'organize';

export interface UtilityFileOperationRequest {
  operation: UtilityFileOperation;
  sources: string[];
  destination?: string;
  find?: string;
  replace?: string;
  renameMode?: UtilityRenameMode;
  startNumber?: number;
  numberPattern?: string;
}

export interface UtilityFileOperationProgress {
  operation: UtilityFileOperation;
  completedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
  percent: number;
  currentPath: string;
}

export interface UtilityFileOperationResult {
  success: boolean;
  updatedSources?: string[];
  error?: string;
}

export interface SpaceHogScanResult {
  rootPath: string;
  totalSize: number;
  folders: SpaceHogFolderEntry[];
  files: SpaceHogFileEntry[];
}

export interface ShortcutItem {
  id: string;
  title: string;
  category: ShortcutCategory;
  target: string; // URL, file path, or app command/path
  subtitle?: string;
  icon?: string; // Icon identifier or emoji
  logoUrl?: string; // Auto-fetched logo image URL
  hotkey?: string; // e.g. '1', 'g', 'v'
  tags: string[];
  launchCount: number;
  lastLaunched?: number;
  isPinned?: boolean;
}

export interface InstalledDesktopApp {
  id: string;
  name: string;
  target: string;
  subtitle: string;
  tags: string[];
  iconUrl?: string;
}

export type SidebarView =
  | 'list'
  | 'settings'
  | 'quick-add'
  | 'edit'
  | 'extensions'
  | 'extension-active';

export type NotchSlideId = 'glance' | 'music' | 'notifications' | 'favorites' | 'cue' | 'clipboard' | 'shelf' | 'habits' | 'ailimits';

export interface HabitItem {
  id: string;
  name: string;
  color: string;
  completedDates: string[]; // YYYY-MM-DD
  createdAt: number;
}

export interface AiProviderSessionItem {
  title: string;
  tokens: number;
  costUsd: number;
  updatedAt: number;
}

export interface AiProviderLimitInfo {
  id: 'claude' | 'codex' | 'antigravity' | 'deepseek' | 'opencode';
  name: string;
  installed: boolean;
  authenticated: boolean;
  planOrTier: string;
  fiveHourPct: number;
  sevenDayPct: number;
  resetFiveHourText: string;
  resetSevenDayText: string;
  tokensToday: number;
  tokensAllTime: number;
  costTodayUsd: number;
  balanceText?: string;
  billingPhase?: 'peak' | 'off-peak';
  weeklyBars: number[]; // 7 days (oldest -> today)
  recentSessions: AiProviderSessionItem[];
  sourceNote: string;
}

export interface NotchSlideConfig {
  id: NotchSlideId;
  name: string;
  description: string;
  enabled: boolean;
}

export interface AppSettings {
  position: 'left' | 'right';
  panelSize: 'small' | 'medium' | 'large';
  panelAlignment: 'top' | 'center' | 'bottom';
  theme: 'dark' | 'light' | 'system';
  autoHide: boolean;
  hoverDelay: number; // ms to wait before auto-hiding
  edgeSensorWidth: number; // px width of edge trigger
  globalShortcut: string; // e.g. 'CommandOrControl+Shift+Space'
  blurStrength: number; // px blur
  glassOpacity: number; // 0.6 - 0.95
  soundEffects: boolean;
  launchInDefaultBrowser: boolean;
  keepOpenOnLaunch: boolean;
  runAtLogin: boolean;
  isPinned: boolean;
  showPreviewChrome: boolean;
  showTopNotch?: boolean; // Pinned dynamic island top-edge notch
  topNotchAlwaysOnTop?: boolean; // Keep top notch stuck above all windows
  edgeDisplayMode?: 'normal' | 'extensions'; // Normal shows apps/websites/folders; extensions shows only extensions in Edge Dock
  notchSlides?: NotchSlideConfig[]; // Dynamic island slide order and visibility
  simulatorMode: boolean; // simulated desktop screen in web preview
  enabledExtensions: ExtensionId[]; // Only pinned extensions are displayed on the edge header
}

export interface LaunchResult {
  success: boolean;
  message: string;
  timestamp: number;
  item: ShortcutItem;
}

export type ActiveTab = 'all' | 'apps' | 'websites' | 'files';

export type ClipboardItemKind = 'text' | 'link' | 'image' | 'code' | 'color' | 'files';

export interface ClipboardEntry {
  id: string;
  kind: ClipboardItemKind;
  text?: string;
  preview: string;
  imageDataUrl?: string;
  imagePath?: string;
  width?: number;
  height?: number;
  filePaths?: string[];
  domain?: string;
  language?: string;
  colorHex?: string;
  signature: string;
  pinned: boolean;
  copyCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ClipboardCopyResult {
  success: boolean;
  message?: string;
  items: ClipboardEntry[];
}

export type ScreenOcrPostAction = 'copy' | 'paste' | 'copy-paste';

export interface ScreenOcrRequest {
  mode: 'screen' | 'region' | 'image';
  imageDataUrl?: string;
  region?: {
    x: number;
    y: number;
    width: number;
    height: number;
    naturalWidth?: number;
    naturalHeight?: number;
  };
  postAction: ScreenOcrPostAction;
}

export interface ScreenOcrResult {
  success: boolean;
  text?: string;
  lines?: string[];
  language?: string;
  imageDataUrl?: string;
  postActionExecuted?: ScreenOcrPostAction;
  error?: string;
}

export interface SpeedtestProgress {
  phase: 'ping' | 'download' | 'upload' | 'complete';
  pingMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
  percent: number;
}

export interface SpeedtestResult {
  success: boolean;
  pingMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
  isp: string;
  clientIp: string;
  serverName: string;
  serverLocation: string;
  serverSponsor: string;
  timestamp: number;
  error?: string;
}

export interface QuickTerminalExecRequest {
  command: string;
  cwd?: string;
}

export interface QuickTerminalExecResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd: string;
  durationMs: number;
}

export type MusicProvider = 'spotify' | 'youtube';

export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  thumbnailUrl?: string;
  provider: 'local' | 'spotify' | 'youtube';
  streamUrl?: string;
  externalUrl?: string;
  videoId?: string;
  filePath?: string;
  playlistId?: string;
  playlistName?: string;
  accountId?: string;
}

export interface MusicPlaylistItem {
  id: string;
  name: string;
  description?: string;
  thumbnailUrl?: string;
  trackCount: number;
  provider: MusicProvider;
  accountId: string;
  externalUrl?: string;
  tracks: MusicTrackItem[];
}

export interface MusicAccountSession {
  id: string;
  provider: MusicProvider;
  email: string;
  name: string;
  avatarUrl?: string;
  partition: string;
  accessToken?: string;
  refreshToken?: string;
  lastSynced: number;
  playlists: MusicPlaylistItem[];
}


export interface EverythingSearchItem {
  name: string;
  path: string;
  parentDir: string;
  extension: string;
  isDirectory: boolean;
  size: number;
  modifiedMs: number;
}

export interface EverythingSearchRequest {
  query: string;
  directory?: string;
  filter?: 'all' | 'folders' | 'apps' | 'docs' | 'code' | 'media' | 'archives';
  maxResults?: number;
  matchCase?: boolean;
  regex?: boolean;
}

export interface EverythingSearchResponse {
  success: boolean;
  engine: 'everything-cli' | 'windows-index' | 'fast-fs';
  items: EverythingSearchItem[];
  currentDir?: string;
  error?: string;
}

export interface GoogleLensSearchResult {
  success: boolean;
  lensUrl?: string;
  ocrText?: string;
  error?: string;
}

export type QuickAiProvider = 'openrouter' | 'openai' | 'gemini' | 'codex';

export interface QuickAiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface QuickAiChatRequest {
  provider: QuickAiProvider;
  apiKey: string;
  model: string;
  messages: QuickAiChatMessage[];
  baseUrl?: string;
}

export interface QuickAiChatResponse {
  success: boolean;
  reply?: string;
  modelUsed?: string;
  error?: string;
}
