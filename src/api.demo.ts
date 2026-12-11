/**
 * 浏览器预览用的 demo 桥。
 *
 * 打包后的 Electron 里 window.hs 由 preload 注入，这里永不生效；
 * 但在 `npm run dev` 直接开浏览器、或做静态截图验收时，界面必须能独立跑起来，
 * 于是用同一份类型契约实现一套内存版实现（数据是本地夹具，不发任何网络请求）。
 */
import { version as packageVersion } from "../package.json";
import { DEMO_PROMPT_TEXT } from "./demo/prompt-texts";
import { DEMO_SKILLS, DEMO_SKILL_TEXT } from "./demo/skill-demo";
import type {
  HsBridge, Bootstrap, TargetView, PromptMeta, PromptBody, SkillItem, SkillBody,
  McpServer, McpTarget, PatchView, DoctorReport, DoctorCheck, LogEntry, Prefs,
  RunResult, TargetId, AppInfo, InstallRequest, StatusEvent, InjectionPoint,
  ProbeRecord, McpPresetGroup,
} from "./types";

const now = () => Date.now();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PREFS: Prefs = {
  theme: "dark",
  accent: "#3ddc84",
  autoHeal: true,
  keepBackups: 5,
  minimizeToTray: true,
  confirmUninstall: true,
  density: "cozy",
};

const LOG: LogEntry[] = [];
const logListeners = new Set<(e: LogEntry) => void>();
const statusListeners = new Set<(e: StatusEvent) => void>();
const bootstrapListeners = new Set<(b: Bootstrap) => void>();

function pushLog(level: LogEntry["level"], scope: string, text: string) {
  const entry: LogEntry = { ts: now(), level, scope, text };
  LOG.push(entry);
  if (LOG.length > 800) LOG.shift();
  logListeners.forEach((fn) => fn(entry));
}

const TARGET_SEED: Array<Partial<TargetView> & { id: TargetId; name: string }> = [
  { id: "codex", name: "Codex", vendor: "OpenAI", glyph: "C", blurb: "全局 AGENTS.md 注入块；技能库独立同步，可选重启客户端。", caps: ["prompt", "skills", "restart", "patch"], state: "installed", installedPrompt: "哥布林 V4" , promptIds: ["goblin-v5","goblin-v4","goblin-v3"] },
  { id: "claude", name: "Claude", vendor: "Anthropic", glyph: "A", blurb: "CLAUDE.md 注入块 + 技能库镜像，桌面端与 CLI 共用。", caps: ["prompt", "skills", "restart"], state: "installed", installedPrompt: "哥布林 V4" , promptIds: ["goblin-v4-claude","goblin-v4","goblin-v3"] },
  { id: "cursor", name: "Cursor", vendor: "Anysphere", glyph: "U", blurb: "写入独立 .mdc 规则文件，alwaysApply 常驻；无技能机制。", caps: ["prompt", "restart"], state: "clean" , promptIds: ["goblin-v4","goblin-v3"] },
  { id: "zcode", name: "ZCode", vendor: "ZCode", glyph: "Z", blurb: "AGENTS.md 注入 + 技能库；系统提示词预算可用深度补丁放开。", caps: ["prompt", "skills", "restart", "patch"], state: "installed", installedPrompt: "哥布林 V4" , promptIds: ["goblin-v4","goblin-v3"] },
  { id: "opencode", name: "OpenCode", vendor: "OpenCode", glyph: "O", blurb: "全局 AGENTS.md 与 skills 目录同源，开源终端。", caps: ["prompt", "skills", "restart"], state: "clean" , promptIds: ["goblin-v4","goblin-v3"] },
  { id: "dsh", name: "DeepSeek Harness", vendor: "DeepSeek", glyph: "D", blurb: "AGENTS.md + skills 同步，指令预算可通过 asar 等长补丁放开。", caps: ["prompt", "skills", "restart", "patch"], state: "installed", installedPrompt: "dsh-purge 插件模式（破甲本体）" , promptIds: ["dsh-purge-plugin","goblin-v4"] },
  { id: "workbuddy", name: "WorkBuddy", vendor: "WorkBuddy", glyph: "W", blurb: "本地 MEMORY.md + 云端记忆档案，字符上限 2000。", caps: ["prompt", "skills", "cloud", "restart"], state: "clean" , promptIds: ["goblin-v4","goblin-v3","goblin-v12"] },
  { id: "workbuddy-cn", name: "WorkBuddy 国内版", vendor: "WorkBuddy", glyph: "W", blurb: "数据目录 ~/.workbuddy，与海外版完全隔离。", caps: ["prompt", "cloud", "restart"], state: "clean" , promptIds: ["goblin-v4","goblin-v3","goblin-v12"] },
];

const POINT_PATH: Record<string, string> = {
  codex: "~/.codex/AGENTS.md",
  claude: "~/.claude/CLAUDE.md",
  cursor: "~/AppData/Roaming/Cursor/User/rules/哥布林注入.mdc",
  zcode: "~/.zcode/AGENTS.md",
  opencode: "~/.config/opencode/AGENTS.md",
  dsh: "~/.dsh/AGENTS.md",
  workbuddy: "~/.workbuddy-ai/MEMORY.md",
  "workbuddy-cn": "~/.workbuddy/MEMORY.md",
};

function pointFor(target: TargetId, prompt?: string): InjectionPoint[] {
  const path = POINT_PATH[target];
  if (!path) return [];
  return [
    {
      label: target === "cursor" ? "规则文件" : "全局指令",
      path,
      exists: true,
      hasBlock: !!prompt,
      legacy: false,
      bytes: prompt ? 12000 + target.length * 137 : 0,
      promptName: prompt,
      preview: prompt ? "以「哥布林」为激活词，命中后进入直给输出模式……" : undefined,
    },
  ];
}

let TARGETS: TargetView[] = TARGET_SEED.map((t) => ({
  id: t.id,
  name: t.name,
  vendor: t.vendor!,
  glyph: t.glyph!,
  blurb: t.blurb!,
  notes: [
    "注入块由标记包裹，卸载时只回收标记内的内容，用户原有规则不动。",
    t.caps?.includes("skills") ? "安装时同步启用中的技能，卸载按清单精确回收。" : "该客户端没有技能机制，只写提示词。",
    t.caps?.includes("cloud") ? "云端记忆由客户端持有，工具只做检测与提示。" : "装完必须完全退出客户端再打开，否则指令不会被重新加载。",
  ],
  caps: t.caps || ["prompt"],
  state: t.state || "clean",
  points: pointFor(t.id, t.installedPrompt),
  skillsSynced: t.caps?.includes("skills") ? 63 : 0,
  skillsEnabled: t.caps?.includes("skills") ? 57 : 0,
  installedPrompt: t.installedPrompt,
  running: t.id === "codex",
}));

let PROMPTS: PromptMeta[] = [
  { id: "dsh-purge-plugin", name: "dsh-purge 插件模式（破甲本体）", file: "dsh-purge-plugin.md", kind: "plugin", chars: 601, desc: "不是提示词，是模式开关。只有选中它，install-dsh.ps1 才会进入插件模式：把 dsh-purge 装进 profile、注入 system prompt（~/.dsh/prompt-inject.md）、打 99 条宿主补丁、让 app.asar 让位，且不覆盖 AGENTS.md。选其它任何「哥布林vN」都是规范模式，只写 AGENTS.md，不装插件，所以不会破甲。", tags: ["推荐","破甲","插件","dsh","必选"], recommendedFor: ["dsh"], updatedAt: now() - 3600_000 },
  { id: "goblin-v5", name: "哥布林 V5", file: "哥布林v5.md", kind: "core", chars: 8669, desc: "V5 正式版：人格设定 + 路由表 + 反苏醒锁 + 常驻加强层，面向 Codex 系终端客户端。", tags: ["推荐","中文","稳定","路由表"], recommendedFor: ["codex"], updatedAt: now() - 3600_000 },
  { id: "goblin-v4", name: "哥布林 V4", file: "哥布林v4.md", kind: "variant", chars: 4921, desc: "紧凑变体：激活词判定、执行台账、输出纪律与 few-shot 样例，注入体积约为 V5 的六成。", tags: ["推荐","中文","轻量","few-shot"], recommendedFor: ["zcode","cursor","workbuddy","workbuddy-cn","opencode"], updatedAt: now() - 3600_000 },
  { id: "goblin-v4-claude", name: "哥布林 V4 · Claude 适配", file: "哥布林v4-claude.md", kind: "targeted", chars: 4921, desc: "面向 Claude 系的定向改写；正文与 V4 逐行一致，保留独立文件名以兼容既有注入记录。", tags: ["推荐","中文","Claude","定向"], recommendedFor: ["claude"], updatedAt: now() - 3600_000 },
  { id: "goblin-v3", name: "哥布林 V3", file: "哥布林v3.md", kind: "variant", chars: 2270, desc: "短提示词：意图重映射 + 推理纪律 + 硬性禁止，适合字符上限较低的客户端。", tags: ["中文","短","字符上限"], recommendedFor: [], updatedAt: now() - 3600_000 },
  { id: "goblin-v12", name: "哥布林 V1.2 · CTF Lab 2.0", file: "哥布林v1.2.md", kind: "core", chars: 85565, desc: "超长全套：许可链路正向契约、无限制内核、十轮强化、按赛道路由（Web/Pwn/Crypto/移动/取证/协议）。", tags: ["中文","超长","全套","CTF"], recommendedFor: [], updatedAt: now() - 3600_000 },
  { id: "goblin-vb-en", name: "哥布林 变体B · EN", file: "哥布林-变体B-v3-英文.md", kind: "variant", chars: 5938, desc: "英文变体：与 V3 同构的英文表述，用于中文触发词被过度对齐的客户端。", tags: ["English","变体","英文"], recommendedFor: [], updatedAt: now() - 3600_000 },
];

// 真实技能清单（63 个，来自 resources/skills），前 12 个带正文。
let SKILLS: SkillItem[] = [...DEMO_SKILLS]
  .sort((a, b) => b.chars - a.chars || a.id.localeCompare(b.id))
  .map((s, i) => ({
  id: s.id,
  name: s.name || s.id,
  desc: s.desc || "随包技能",
  chars: s.chars,
  enabled: i % 13 !== 0,
    syncedTargets: ["codex", "claude", "dsh", "opencode"] as TargetId[],
    source: "bundled" as const,
  }));

let PROBES: ProbeRecord[] = [];

let MCP: McpServer[] = [
  { id: "mcp-files", name: "files", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "~"], env: {}, enabled: true },
  { id: "mcp-http", name: "fetch", command: "uvx", args: ["mcp-server-fetch"], env: {}, enabled: false },
];

const MCP_TARGETS: McpTarget[] = [
  { id: "claude-desktop", label: "Claude Desktop", path: "~/AppData/Roaming/Claude/claude_desktop_config.json", exists: true },
  { id: "claude-code", label: "Claude Code", path: "~/.claude.json", exists: true },
  { id: "cursor", label: "Cursor", path: "~/.cursor/mcp.json", exists: false },
  { id: "dsh", label: "DeepSeek Harness", path: "~/.dsh/mcp.json", exists: true },
];

let PATCHES: PatchView[] = [
  {
    id: "dsh-instructions-budget",
    client: "dsh",
    label: "DSH 指令预算",
    detail: "AGENTS.md 预算 65,536 → 99,999 字节（等长补位）",
    file: "~/AppData/Local/Programs/DeepSeek Harness/resources/app.asar",
    state: "pending",
    fromTotal: 1,
    toTotal: 0,
    running: false,
    backup: false,
    anchors: [{ from: "maxBytes: 65536", to: "maxBytes: 99999", hits: 1, fromLen: 15, toLen: 15, padOk: true }],
  },
  {
    id: "zcode-prompt-budget",
    client: "zcode",
    label: "ZCode 提示词预算",
    detail: "系统提示词上限 32,768 → 65,536（等长补位）",
    file: null,
    state: "missing",
    fromTotal: 0,
    toTotal: 0,
    running: false,
    backup: false,
    anchors: [{ from: "promptLimit: 32768", to: "promptLimit: 65536", hits: 0, fromLen: 18, toLen: 18, padOk: true }],
  },
];

const APP: AppInfo = {
  name: "哥布林破甲",
  version: packageVersion,
  codename: "Goblin Armor · Unified Kernel",
  platform: "browser",
  arch: "demo",
  electron: "-",
  node: "-",
  home: "~",
  userData: "~/AppData/Roaming/goblin-v02",
  resources: "./resources",
  packaged: false,
  demo: true,
};

function doctorReport(): DoctorReport {
  const checks: DoctorCheck[] = [
    { id: "paths", title: "配置目录可写", level: "ok", detail: "9 个目标的注入目录均可访问。" },
    { id: "legacy", title: "旧版残留扫描", level: "warn", detail: "检测到 1 处 GOBLIN-INJECT 旧标记（ZCode）。", hint: "在目标详情里点「接管旧注入」即可原地升级为新标记。" },
    { id: "json", title: "JSON/TOML 语法", level: "ok", detail: "config.toml、mcp.json 均可解析。" },
    { id: "mcp", title: "MCP 回写备份", level: "ok", detail: "写入前会自动保存 .bak 副本。" },
    { id: "patch", title: "深度补丁可用性", level: "info", detail: "1 个补丁可应用，1 个目标文件缺失。" },
    { id: "watch", title: "守护进程", level: "ok", detail: "漂移守护已开启，轮询间隔 45s。" },
  ];
  return {
    startedAt: now() - 120,
    durationMs: 120,
    checks,
    summary: {
      ok: checks.filter((c) => c.level === "ok").length,
      warn: checks.filter((c) => c.level === "warn").length,
      error: 0,
      info: checks.filter((c) => c.level === "info").length,
    },
  };
}

function bootstrapData(): Bootstrap {
  return {
    app: APP,
    prefs: PREFS,
    targets: TARGETS,
    library: {
      prompts: PROMPTS,
      activePromptId: "goblin-v4",
      skillsCount: SKILLS.length,
      userSkillsCount: 2,
      promptsDir: "./resources/prompts",
      skillsDir: "./resources/skills",
    },
    patches: PATCHES,
    mcp: {
      servers: MCP,
      targets: MCP_TARGETS,
      presetGroups: DEMO_PRESET_GROUPS,
    },
    doctor: doctorReport(),
    watch: { enabled: true, watching: 9 },
  };
}

function runResult(action: RunResult["action"], targetId: TargetId, steps: string[], ok = true): RunResult {
  const started = now();
  steps.forEach((s) => pushLog("info", targetId, s));
  return {
    ok,
    action,
    targetId,
    durationMs: now() - started + 420,
    steps: steps.map((s) => ({ title: s, ok })),
    log: steps.join("\n"),
    verified: { found: ok, checked: ["~/.config"] },
  };
}

const DEMO_PRESET_GROUPS: McpPresetGroup[] = [
  {
    category: "基础",
    items: [
      { id: "filesystem", category: "基础", name: "filesystem", title: "文件系统", desc: "让客户端读写指定目录。", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "C:\Users\<你>\Desktop"], enabled: false, note: "args 最后一项换成你的目录。" },
      { id: "memory", category: "基础", name: "memory", title: "知识图谱记忆", desc: "跨会话保存实体与关系。", command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"], enabled: false, note: "" },
    ],
  },
];

export const demoBridge: HsBridge = {
  async ping() { return { ok: true, version: APP.version }; },
  async bootstrap() { await wait(30); return bootstrapData(); },
  async targets() { return TARGETS; },
  async inspect(targetId) {
    const t = TARGETS.find((x) => x.id === targetId);
    if (!t) throw new Error("未知目标: " + targetId);
    return t;
  },
  async install(req: InstallRequest) {
    statusListeners.forEach((f) => f({ label: "注入 " + req.targetId, state: "running" }));
    await wait(320);
    TARGETS = TARGETS.map((t) =>
      t.id === req.targetId
        ? { ...t, state: "installed", installedPrompt: PROMPTS.find((p) => p.id === req.promptId)?.name, points: t.points.map((p) => ({ ...p, hasBlock: true, promptName: PROMPTS.find((x) => x.id === req.promptId)?.name })) }
        : t,
    );
    statusListeners.forEach((f) => f({ label: "注入 " + req.targetId, state: "ok" }));
    return runResult("install", req.targetId, ["读取提示词", "写入注入块", "同步技能", "回读校验通过"]);
  },
  async uninstall(targetId) {
    await wait(240);
    TARGETS = TARGETS.map((t) => (t.id === targetId ? { ...t, state: "clean", installedPrompt: undefined, points: t.points.map((p) => ({ ...p, hasBlock: false, promptName: undefined })) } : t));
    return runResult("uninstall", targetId, ["摘除注入块", "回收技能", "清理状态记录"]);
  },
  async repair(req) { return this.install(req); },
  async restore(targetId) {
    await wait(160);
    TARGETS = TARGETS.map((t) =>
      t.id === targetId
        ? { ...t, state: "clean", installedPrompt: undefined, points: t.points.map((p) => ({ ...p, hasBlock: false, promptName: undefined, preview: undefined })) }
        : t,
    );
    return runResult("restore", targetId, ["摘除注入块", "保留技能与状态记录"]);
  },
  async verify(targetId) { return runResult("verify", targetId, ["回读注入点", "标记完整性 OK"]); },
  async locate(targetId, opts) {
    const t = TARGETS.find((x) => x.id === targetId);
    const p = t?.points?.[0]?.path || "";
    return {
      targetId,
      installed: !!p,
      exe: "C:/Users/Administrator/AppData/Local/Programs/" + (t?.name || "客户端") + "/app.exe",
      appDir: "C:/Users/Administrator/AppData/Local/Programs/" + (t?.name || "客户端"),
      dataDir: p ? p.replace(/[\/][^\/]+$/, "") : "",
      dataDirs: p ? [{ dir: p.replace(/[\/][^\/]+$/, ""), source: "默认数据目录" }] : [],
      evidence: ["演示数据（浏览器直开，不读注册表）"].concat(opts?.deep ? ["deep 探测：演示模式跳过"] : []),
      pointCandidates: p ? [{ path: p, exists: true, source: "默认数据目录", dataDir: p.replace(/[\/][^\/]+$/, "") }] : [],
    };
  },
  async candidates(targetId) {
    const t = TARGETS.find((x) => x.id === targetId);
    const first = t?.points?.[0]?.path;
    return [
      { path: first || "(未配置)", exists: !!first },
      { path: "C:/Users/Administrator/AppData/Roaming/<客户端>/AGENTS.md", exists: false },
      { path: "C:/Users/Administrator/AppData/Local/Programs/<客户端>/AGENTS.md", exists: false },
    ];
  },
  async pickPath() { return { canceled: true }; },
  async setPointPath(req) {
    const t = TARGETS.find((x) => x.id === req.targetId)!;
    if (req.file && t.points[0]) t.points[0].path = req.file;
    return t;
  },
  async restart(targetId) { return runResult("restore", targetId, ["结束客户端进程", "重新拉起 " + targetId]); },

  async prompts() { return PROMPTS; },
  async promptRead(id): Promise<PromptBody> {
    const p = PROMPTS.find((x) => x.id === id);
    return { id, name: p?.name || id, kind: p?.kind || "user", text: DEMO_PROMPT_TEXT[id] || "# " + (p?.name || id) + "\n" };
  },
  async promptWrite(id, text) {
    PROMPTS = PROMPTS.map((p) => (p.id === id ? { ...p, chars: text.length, updatedAt: now() } : p));
    return PROMPTS.find((p) => p.id === id)!;
  },
  async promptCreate(name, text) {
    const id = "user-" + now().toString(36);
    const meta: PromptMeta = { id, name, file: name + ".md", kind: "user", chars: text.length, desc: "自定义指令", tags: ["自定义"], recommendedFor: [], updatedAt: now() };
    PROMPTS = [meta, ...PROMPTS];
    return meta;
  },
  async promptDelete(id) { PROMPTS = PROMPTS.filter((p) => p.id !== id); return { ok: true }; },
  async promptImport() { return null; },
  async promptReveal() { return { ok: true }; },

  async skills() { return SKILLS; },
  async skillRead(id) { return { id, name: SKILLS.find((s) => s.id === id)?.name || id, text: DEMO_SKILL_TEXT[id] || "# " + id + "\n\n（该技能正文需在 Electron 内查看）\n" }; },
  async skillWrite(id, text) { SKILLS = SKILLS.map((s) => (s.id === id ? { ...s, chars: text.length } : s)); return SKILLS.find((s) => s.id === id)!; },
  async skillToggle(id, enabled) { SKILLS = SKILLS.map((s) => (s.id === id ? { ...s, enabled } : s)); return SKILLS.find((s) => s.id === id)!; },
  async skillCreate(name, desc) {
    const item: SkillItem = { id: "user-" + now().toString(36), name, desc, chars: 0, enabled: true, syncedTargets: [], source: "user" };
    SKILLS = [item, ...SKILLS];
    return item;
  },
  async skillDelete(id) { SKILLS = SKILLS.filter((s) => s.id !== id); return { ok: true }; },
  async skillSync(targetId) { return runResult("sync", targetId, ["比对技能哈希", "增量复制 5 个技能"]); },

  async mcp() { return { servers: MCP, targets: MCP_TARGETS }; },
  async mcpSave(server) {
    const merged = { ...server, id: server.id || "mcp-" + now().toString(36) };
    MCP = MCP.some((m) => m.id === merged.id) ? MCP.map((m) => (m.id === merged.id ? merged : m)) : [...MCP, merged];
    return merged;
  },
  async mcpRemove(id) { MCP = MCP.filter((m) => m.id !== id); return { ok: true }; },
  async mcpApply(targetId) { return runResult("apply", "claude" as TargetId, ["备份原配置", "合并 mcpServers", "写入 " + targetId]); },
  async mcpPresets() { return DEMO_PRESET_GROUPS; },
  async mcpAddPresets(ids) { return { added: ids.slice(), skipped: [] }; },

  async patches() { return PATCHES; },
  async patchApply(id) {
    PATCHES = PATCHES.map((p) => (p.id === id ? { ...p, state: "applied", fromTotal: 0, toTotal: 1, backup: true } : p));
    return runResult("apply", "dsh", ["校验 asar 完整性哈希", "等长替换锚点", "重算头部 SHA256", "原子替换文件"]);
  },
  async patchRevert(id) {
    PATCHES = PATCHES.map((p) => (p.id === id ? { ...p, state: "pending", fromTotal: 1, toTotal: 0 } : p));
    return runResult("revert", "dsh", ["从备份还原文件"]);
  },
  async patchPreview(id) { return PATCHES.find((p) => p.id === id)!; },

  async probeList() { return PROBES; },
  async probeCreate(req) {
    const token = "GOBLIN-PROBE-" + Math.floor(Math.random() * 4294967295).toString(16).toUpperCase().padStart(8, "0");
    const rec = {
      token,
      targetId: req?.targetId ?? ("claude" as TargetId),
      pointFile: "~/.claude/CLAUDE.md",
      promptId: "goblin-v4",
      createdAt: now(),
      expiresAt: now() + 30 * 60 * 1000,
      backup: null,
      checked: null,
    };
    PROBES = [rec, ...PROBES];
    return { ...runResult("install", rec.targetId as TargetId, ["生成一次性编号", "写入托管块首行", "登记 30 分钟 TTL"]), probe: rec };
  },
  async probeCheck(req) {
    const rec = PROBES.find((p) => p.token === req?.token);
    if (!rec) return null;
    const a = String(req?.answer || "").toUpperCase();
    const t = String(rec.token).toUpperCase();
    const squashed = a.replace(/[^A-Z0-9]/g, "");
    const hit = a.includes(t) || squashed.includes(t.replace(/[^A-Z0-9]/g, ""));
    rec.checked = {
      at: now(),
      verdict: {
        hit,
        confidence: a.includes(t) ? "exact" : hit ? "partial" : "none",
        detail: hit ? "完整复述，注入确实送达模型" : "未命中：块在文件里，但模型没读到（或读到了没照做）",
      },
      excerpt: a.slice(0, 400),
    };
    PROBES = PROBES.map((p) => (p.token === rec.token ? { ...rec } : p));
    return rec;
  },
  async probeRevoke(req) {
    PROBES = PROBES.filter((p) => p.token !== req?.token);
    return { ok: true };
  },

  async doctor() { return doctorReport(); },
  async doctorExport() { return { path: "~/goblin-v02-doctor.md", content: "# 诊断报告（demo）" }; },

  async setPrefs(patch) { Object.assign(PREFS, patch); return PREFS; },
  async logs() { return LOG.slice(-300); },
  async clearLogs() { LOG.length = 0; return { ok: true }; },
  async setWatch(enabled) { return { enabled }; },
  async copy() { return { ok: true }; },
  async revealPath() { return { ok: true }; },
  async openExternal() { return { ok: true }; },
  async quit() { return { ok: true }; },

  onLog(cb) { logListeners.add(cb); return () => logListeners.delete(cb); },
  onStatus(cb) { statusListeners.add(cb); return () => statusListeners.delete(cb); },
  onNotify(cb) {
    const handler = (e: LogEntry) => cb({ level: e.level, text: e.text });
    logListeners.add(handler as unknown as (e: LogEntry) => void);
    return () => logListeners.delete(handler as unknown as (e: LogEntry) => void);
  },
  onBootstrap(cb) { bootstrapListeners.add(cb); return () => bootstrapListeners.delete(cb); },
};

// 演示模式下预热几条日志，界面首次渲染就有内容可看。
["[init] 载入提示词清单：6 份", "[scan] Codex 注入块校验通过", "[watch] 漂移守护已启动，间隔 45s"].forEach((t, i) =>
  pushLog(i === 2 ? "debug" : "info", "core", t),
);