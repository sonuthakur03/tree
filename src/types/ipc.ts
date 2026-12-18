export type DockEdge = "left" | "right";

export type AppErrorCode =
  | "INVALID_PATH"
  | "PATH_TRAVERSAL"
  | "NOT_FOUND"
  | "VALIDATION"
  | "DATABASE"
  | "IO"
  | "NETWORK"
  | "MEDIA"
  | "FOCUS_HOOK"
  | "PROTECTED_PROCESS"
  | "SCREENSHOT"
  | "OLLAMA"
  | "WINDOW"
  | "INTERNAL";

export interface AppError {
  code: AppErrorCode;
  message: string;
}

export interface WindowState {
  edge: DockEdge;
  collapsed: boolean;
  widthPx: number;
  alwaysOnTop: boolean;
  yPx?: number | null;
}

export interface AppSettings {
  dockEdge: DockEdge;
  notesVaultDir: string | null;
  inboxNoteFilename: string;
  screenshotDir: string | null;
  musicDownloadDir: string | null;
  toggleHotkey: string;
  clipHotkey: string;
  defaultAiModel: string;
  aiProvider: string;
  geminiApiKey: string | null;
  timerChimeEnabled: boolean;
  themeMode: "light" | "dark";
}

export type AppSettingsPatch = Partial<AppSettings>;

export interface NoteMeta {
  id: number;
  title: string;
  path: string;
  tags: string[];
  sizeBytes: number;
  createdAtUnix: number;
  updatedAtUnix: number;
}

export interface NoteClipEvent {
  path: string;
  preview: string;
  savedAtUnix: number;
}

export type TimerMode =
  | "pomodoro_work"
  | "pomodoro_short_break"
  | "pomodoro_long_break"
  | "custom"
  | "stopwatch";

export type TimerStatus = "idle" | "running" | "paused" | "completed";

export interface TimerStartRequest {
  mode: TimerMode;
  durationSecs?: number;
  label?: string;
}

export interface TimerState {
  mode: TimerMode;
  status: TimerStatus;
  elapsedSecs: number;
  targetSecs: number | null;
  label: string | null;
}

export interface TimerSession {
  id: number;
  mode: TimerMode;
  label: string | null;
  targetSecs: number | null;
  actualSecs: number;
  completed: boolean;
  startedAtUnix: number;
  endedAtUnix: number;
}

export interface RssFeed {
  id: number;
  url: string;
  title: string;
  enabled: boolean;
  lastFetchedUnix: number | null;
}

export interface NewsItem {
  id: string;
  feedUrl: string;
  feedTitle: string;
  title: string;
  link: string;
  publishedAtUnix: number | null;
  summary: string | null;
}

export interface FeedError {
  feedUrl: string;
  reason: string;
}

export interface NewsFetchResult {
  items: NewsItem[];
  failedFeeds: FeedError[];
  fromCache: boolean;
}

export interface StockWatchItem {
  id: number;
  symbol: string;
  displayName: string | null;
  lastPrice: number | null;
  lastChangePct: number | null;
  updatedAtUnix: number | null;
}

export interface StockQuote {
  symbol: string;
  name: string;
  price: number;
  changeAbs: number;
  changePct: number;
  currency: string;
  updatedAtUnix: number;
}

export interface StocksFetchResult {
  quotes: StockQuote[];
  failedSymbols: string[];
  fromCache: boolean;
}

export type TrackKind = "youtube" | "local";

export interface TrackResult {
  id: string;
  kind: TrackKind;
  title: string;
  artist: string;
  durationSecs: number | null;
  source: string;
  thumbnailUrl?: string | null;
}

export type PlaybackStatus = "stopped" | "loading" | "playing" | "paused";

export interface PlaybackState {
  status: PlaybackStatus;
  currentTrack: TrackResult | null;
  positionSecs: number;
  durationSecs: number | null;
  volume: number;
  shuffle: boolean;
  queue: TrackResult[];
}

export interface MusicPlaylist {
  id: number;
  name: string;
  tracks: TrackResult[];
  createdAtUnix: number;
}

export type FocusModeType = "blocklist" | "allowlist";
export type FocusRuleKind = "app" | "domain";

export interface FocusConfig {
  mode: FocusModeType;
  durationMins?: number;
  apps: string[];
  domains: string[];
}

export interface FocusState {
  active: boolean;
  mode: FocusModeType;
  apps: string[];
  domains: string[];
  endsAtUnix: number | null;
}

export interface FocusRule {
  id: number;
  kind: FocusRuleKind;
  value: string;
  mode: FocusModeType;
  enabled: boolean;
}

export interface FocusRuleInput {
  kind: FocusRuleKind;
  value: string;
  mode: FocusModeType;
  enabled: boolean;
}

export interface ScreenshotResult {
  path: string;
  width: number;
  height: number;
  createdAtUnix: number;
}

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface OllamaStatus {
  available: boolean;
  endpoint: string;
  models: string[];
}

export interface AiTokenEvent {
  requestId: string;
  token: string;
  done: boolean;
}

export interface AiErrorEvent {
  requestId: string;
  error: AppError;
}
