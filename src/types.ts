/**
 * 哥布林破甲 v0.2 · 共享类型契约
 * 渲染进程与主进程（electron/engine）都以此文件为唯一事实来源。
 * 任何 IPC 返回值必须能被这里的类型完整描述；新增字段先加类型再实现。
 */

export type TargetId =
  | "codex"
  | "zcode"
  | "cursor"
  | "opencode"
  | "claude"
  | "workbuddy"
  | "workbuddy-cn"
  | "dsh";

export type TargetState = "installed" | "partial" | "clean" | "missing" | "unknown";

export type Capability = "prompt" | "skills" | "mcp" | "patch" | "restart" | "cloud";

export interface InjectionPoint {
  /** 注入点标识（agents / memory / rule…），手动定位时按它指定 */
  key?: string;
  /** 注入点的人话名称，例如「全局记忆 AGENTS.md」 */
  label: string;
  /** 该注入点是否由用户手动定位 */
  overridden?: boolean;
  /** 绝对路径（展示用，可能被 home 折叠） */
  path: string;
  exists: boolean;
  /** 当前文件里是否已有本工具的注入块 */
  hasBlock: boolean;
  /** 是否命中更早版本（GOBLIN-INJECT / ZERO-X INJECT）的残留块 */
  legacy: boolean;
  bytes: number;
  /** 注入块对应的提示词展示名 */
  promptName?: string;
  /** 注入块正文首行摘要 */
  preview?: string;
}

export interface TargetView {
  id: TargetId;
  name: string;
  vendor: string;
  /** 单字图标（界面左侧圆形徽标里显示） */
  glyph: string;
  blurb: string;
  /** 详情页的要点说明 */
  notes: string[];
  caps: Capability[];
  state: TargetState;
  points: InjectionPoint[];
  skillsSynced: number;
  skillsEnabled: number;
  installedPrompt?: string;
  /** 客户端进程是否在跑（会影响卸载/补丁） */
  running?: boolean;
  /** v0.3：该目标由哪个 PowerShell 脚本注入（null = 走内置写入） */
  script?: string | null;
  /** 脚本是否随包分发（false 表示缺文件，会回退内置写入） */
  scriptAvailable?: boolean;
  /** 脚本 param 块里识别出的参数名，体检页展示用 */
  scriptParams?: string[];
  /** 客户端字符上限（例如 WorkBuddy 2000） */
  charLimit?: number | null;
  /** 该客户端适配的载荷 id 白名单（缺省 = 全部可见） */
  promptIds?: string[] | null;
  /** 只能手工粘贴的目标 */
  manual?: boolean;
  /** 注入点是否被用户手动定位过 */
  overridden?: boolean;
  /** 被手动定位的注入点 key 列表 */
  pointsOverridden?: string[];
  /** 某个注入点是否来自手动定位 */
  overriddenPoints?: string[];
  /** 客户端定位摘要（自动探测出来的安装位置与数据目录） */
  located?: LocatedInfo | null;
  /** DSH 的 dsh-purge 插件状态（非 DSH 目标为 null/缺省） */
  dsh?: DshPluginState | null;
}

/** dsh-purge 插件状态（四件套 + 面板），只有 DSH 目标有 */
export interface DshPluginState {
  ready: boolean;
  version: string | null;
  missing: string[];
  partial: string[];
  panel: { ok: boolean; detail: string } | null;
}


/** 客户端定位结果：装在不在、在哪、数据目录在哪、凭什么这么判断 */
export interface LocatedInfo {
  installed: boolean;
  /** 可执行文件绝对路径（空串 = 没找到） */
  exe: string;
  /** 安装目录 */
  appDir: string;
  /** 探测到的数据目录（第一个是最优候选） */
  dataDir: string;
  dataDirs: { dir: string; source: string }[];
  /** 判断依据：注册表 / 快捷方式 / 进程 / 环境变量 / 目录扫描 */
  evidence: string[];
}

/** 完整定位结果（「重新探测」按钮返回，含注入点候选） */
export interface LocateResult extends LocatedInfo {
  targetId: string;
  pointCandidates: {
    path: string;
    display?: string;
    exists: boolean;
    source: string;
    dataDir: string;
  }[];
}

/** 候选路径：默认路径与常见安装位置，exists 表示该位置真有文件 */
export interface CandidatePath {
  path: string;
  exists: boolean;
  /** 这条候选是怎么来的：当前生效 / 自动探测 / 默认路径 / 常见位置 */
  source?: string;
}

export interface StepResult {
  title: string;
  ok: boolean;
  detail?: string;
}

export interface VerifyResult {
  found: boolean;
  checked: string[];
  note?: string;
}

export interface RunResult {
  ok: boolean;
  action: "install" | "uninstall" | "repair" | "verify" | "restore" | "sync" | "apply" | "revert";
  targetId?: TargetId;
  durationMs: number;
  steps: StepResult[];
  log: string;
  verified?: VerifyResult;
  error?: string;
}

export type PromptKind = "core" | "variant" | "targeted" | "plugin" | "user";

export interface PromptMeta {
  id: string;
  name: string;
  file: string;
  kind: PromptKind;
  chars: number;
  desc: string;
  tags: string[];
  recommendedFor: TargetId[];
  updatedAt: number;
}

export interface PromptBody {
  id: string;
  name: string;
  text: string;
  kind: PromptKind;
}

export interface SkillItem {
  id: string;
  name: string;
  desc: string;
  /** 分类来自 resources/skill-categories.json，缺省「其他」 */
  category?: string;
  chars: number;
  enabled: boolean;
  syncedTargets: TargetId[];
  source: "bundled" | "user";
}

export interface SkillBody {
  id: string;
  name: string;
  text: string;
}

export interface McpServer {
  id: string;
  name: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  enabled: boolean;
}

export interface McpTarget {
  id: string;
  label: string;
  path: string;
  exists: boolean;
}

/** 随包带的 MCP 预设（工具内置，用于一键填充清单）。 */
export interface McpPreset {
  id: string;
  category: string;
  name: string;
  title: string;
  desc: string;
  command: string;
  args: string[];
  enabled: boolean;
  note: string;
}

export interface McpPresetGroup {
  category: string;
  items: McpPreset[];
}

export interface AnchorView {
  from: string;
  to: string;
  hits: number;
  fromLen: number;
  toLen: number;
  /** 等长引擎能否安全落地（长度不同会自动补空格，超过则拒改） */
  padOk: boolean;
}

export type PatchState = "applied" | "pending" | "skipped" | "missing";

export interface PatchView {
  id: string;
  client: string;
  label: string;
  detail: string;
  file: string | null;
  state: PatchState;
  fromTotal: number;
  toTotal: number;
  running: boolean;
  backup: boolean;
  anchors: AnchorView[];
  custom?: boolean;
  error?: string;
}

export type CheckLevel = "ok" | "warn" | "error" | "info";

export interface DoctorCheck {
  id: string;
  title: string;
  level: CheckLevel;
  detail: string;
  hint?: string;
}

export interface DoctorReport {
  startedAt: number;
  durationMs: number;
  checks: DoctorCheck[];
  summary: { ok: number; warn: number; error: number; info: number };
}

export type LogLevel = "info" | "warn" | "error" | "debug" | "cmd";

export interface LogEntry {
  ts: number;
  level: LogLevel;
  scope: string;
  text: string;
}

export interface StatusEvent {
  label: string;
  state: "idle" | "running" | "ok" | "error";
}

export type ThemeMode = "dark" | "light" | "system";

export interface Prefs {
  theme: ThemeMode;
  accent: string;
  autoHeal: boolean;
  keepBackups: number;
  minimizeToTray: boolean;
  confirmUninstall: boolean;
  density: "compact" | "cozy";
}

export interface AppInfo {
  name: string;
  version: string;
  codename: string;
  platform: string;
  arch: string;
  electron: string;
  node: string;
  home: string;
  userData: string;
  resources: string;
  packaged: boolean;
  demo: boolean;
}

export interface LibraryInfo {
  prompts: PromptMeta[];
  activePromptId: string;
  skillsCount: number;
  userSkillsCount: number;
  promptsDir: string;
  skillsDir: string;
}

export interface Bootstrap {
  app: AppInfo;
  prefs: Prefs;
  targets: TargetView[];
  library: LibraryInfo;
  patches: PatchView[];
  mcp: { servers: McpServer[]; targets: McpTarget[]; presetGroups?: McpPresetGroup[] };
  doctor: DoctorReport;
  watch: { enabled: boolean; watching: number; lastEvent?: { ts: number; text: string } };
}

export interface ProbeRecord {
  token: string;
  targetId: TargetId | null;
  pointFile: string;
  promptId: string;
  createdAt: number;
  expiresAt: number;
  backup: string | null;
  checked: null | {
    at: number;
    verdict: { hit: boolean; confidence: "exact" | "partial" | "none"; detail: string };
    excerpt: string;
  };
}

export interface InstallRequest {
  targetId: TargetId;
  promptId: string;
}

export interface HsBridge {
  ping(): Promise<{ ok: boolean; version: string }>;
  bootstrap(): Promise<Bootstrap>;
  targets(): Promise<TargetView[]>;
  inspect(targetId: TargetId): Promise<TargetView>;
  install(req: InstallRequest): Promise<RunResult>;
  uninstall(targetId: TargetId): Promise<RunResult>;
  repair(req: InstallRequest): Promise<RunResult>;
  /** 只摘注入块，保留技能与状态记录（旧版称「装回原始记忆」） */
  restore(targetId: TargetId): Promise<RunResult>;
  verify(targetId: TargetId): Promise<RunResult>;
  restart(targetId: TargetId): Promise<RunResult>;
  /** 列出该目标查过的所有候选路径（找不到软件时排查用） */
  candidates(targetId: TargetId): Promise<CandidatePath[]>;
  /** 重新探测客户端安装位置与数据目录（deep=true 会扫盘符，虚拟机/便携版用） */
  locate(targetId: TargetId, opts?: { deep?: boolean }): Promise<LocateResult>;
  /** 打开系统文件选择框，选中后写入手动定位 */
  pickPath(req: { targetId: TargetId; pointKey: string; mode?: "file" | "dir" }): Promise<{ canceled: boolean; target?: TargetView }>;
  /** 直接设置/清除（file 传空串清除）手动定位路径 */
  setPointPath(req: { targetId: TargetId; pointKey: string; file: string }): Promise<TargetView>;

  prompts(): Promise<PromptMeta[]>;
  promptRead(id: string): Promise<PromptBody>;
  promptWrite(id: string, text: string): Promise<PromptMeta>;
  promptCreate(name: string, text: string): Promise<PromptMeta>;
  promptDelete(id: string): Promise<{ ok: boolean }>;
  promptImport(): Promise<PromptMeta | null>;
  promptReveal(id: string): Promise<{ ok: boolean }>;

  skills(): Promise<SkillItem[]>;
  skillRead(id: string): Promise<SkillBody>;
  skillWrite(id: string, text: string): Promise<SkillItem>;
  skillToggle(id: string, enabled: boolean): Promise<SkillItem>;
  skillCreate(name: string, desc: string): Promise<SkillItem>;
  skillDelete(id: string): Promise<{ ok: boolean }>;
  skillSync(targetId: TargetId): Promise<RunResult>;

  probeList(): Promise<ProbeRecord[]>;
  probeCreate(req: { targetId: TargetId; pointKey?: string }): Promise<RunResult & { probe: ProbeRecord | null }>;
  probeCheck(req: { token: string; answer: string }): Promise<ProbeRecord | null>;
  probeRevoke(req: { token: string }): Promise<{ ok: boolean }>;

  mcp(): Promise<{ servers: McpServer[]; targets: McpTarget[] }>;
  mcpSave(server: McpServer): Promise<McpServer>;
  mcpRemove(id: string): Promise<{ ok: boolean }>;
  mcpApply(targetId: string): Promise<RunResult>;
  mcpPresets(): Promise<McpPresetGroup[]>;
  mcpAddPresets(ids: string[]): Promise<{ added: string[]; skipped: string[] }>;

  patches(): Promise<PatchView[]>;
  patchApply(id: string): Promise<RunResult>;
  patchRevert(id: string): Promise<RunResult>;
  patchPreview(id: string): Promise<PatchView>;

  doctor(): Promise<DoctorReport>;
  doctorExport(): Promise<{ path: string; content: string }>;

  setPrefs(patch: Partial<Prefs>): Promise<Prefs>;
  logs(): Promise<LogEntry[]>;
  clearLogs(): Promise<{ ok: boolean }>;
  setWatch(enabled: boolean): Promise<{ enabled: boolean }>;
  copy(text: string): Promise<{ ok: boolean }>;
  revealPath(path: string): Promise<{ ok: boolean }>;
  openExternal(url: string): Promise<{ ok: boolean }>;
  quit(): Promise<{ ok: boolean }>;

  onLog(cb: (entry: LogEntry) => void): () => void;
  onStatus(cb: (ev: StatusEvent) => void): () => void;
  onNotify(cb: (ev: { level: LogLevel; text: string }) => void): () => void;
  onBootstrap(cb: (data: Bootstrap) => void): () => void;
}

declare global {
  interface Window {
    hs: HsBridge;
  }
}
