/**
 * 全局状态层：StoreProvider + useStore。
 *
 * 约定（docs/UI-CONTRACT.md 第 5 节）：
 * - 页面只从这里取数据，不直接调用 src/api.ts；
 * - 页面调用 actions，动作内部统一 execute / busy / toast / refresh，不重复包裹 run；
 * - 日志上限 500 条，失败不抛给 React 边界。
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api";
import type {
  AppInfo,
  Bootstrap,
  CandidatePath,
  LocateResult,
  DoctorReport,
  LogEntry,
  McpServer,
  McpPresetGroup,
  McpTarget,
  PatchView,
  Prefs,
  ProbeRecord,
  PromptBody,
  PromptMeta,
  RunResult,
  SkillBody,
  SkillItem,
  StatusEvent,
  TargetId,
  TargetView,
} from "../types";
import { errorText, formatDuration } from "../lib/format";
import { accentInk, accentText } from "../lib/color";

export const DEFAULT_PREFS: Prefs = {
  theme: "dark",
  accent: "#3ddc84",
  autoHeal: true,
  keepBackups: 5,
  minimizeToTray: true,
  confirmUninstall: true,
  density: "cozy",
};

export const ACCENT_OPTIONS = [
  { value: "#3ddc84", label: "苔绿" },
  { value: "#63b3ed", label: "钢蓝" },
  { value: "#f2c14e", label: "琥珀" },
  { value: "#a78bfa", label: "紫晶" },
  { value: "#fb7185", label: "珊瑚" },
  { value: "#9db4a8", label: "岩灰" },
] as const;

export type ToastTone = "ok" | "warn" | "danger" | "info";

export interface ToastItem {
  id: number;
  tone: ToastTone;
  text: string;
}

export interface StoreActions {
  install(targetId: TargetId, promptId: string): Promise<RunResult>;
  uninstall(targetId: TargetId): Promise<RunResult>;
  restore(targetId: TargetId): Promise<RunResult>;
  verify(targetId: TargetId): Promise<RunResult>;
  verifyMany(targetIds: TargetId[], label?: string): Promise<RunResult>;
  /** 列出候选路径，用于「找不到软件」时排查 */
  candidates(targetId: TargetId): Promise<CandidatePath[]>;
  /** 重新探测客户端（装在哪、数据在哪），deep 才扫盘符 */
  locate(targetId: TargetId, deep?: boolean): Promise<LocateResult>;
  /** 打开系统选择框并写入手动定位 */
  pickPoint(targetId: TargetId, pointKey: string, mode?: "file" | "dir"): Promise<boolean>;
  /** 直接用给定绝对路径写入手动定位（候选列表里点「用这个」） */
  setPointPathFile(targetId: TargetId, pointKey: string, file: string): Promise<void>;
  /** 清除某个注入点的手动定位 */
  clearPoint(targetId: TargetId, pointKey: string): Promise<void>;
  restart(targetId: TargetId): Promise<RunResult>;
  skillSync(targetId: TargetId): Promise<RunResult>;
  mcpApply(targetId: string): Promise<RunResult>;
  probeCreate(targetId: TargetId, pointKey?: string): Promise<RunResult>;
  probeCheck(token: string, answer: string): Promise<void>;
  probeRevoke(token: string): Promise<void>;
  patchApply(id: string): Promise<RunResult>;
  patchRevert(id: string): Promise<RunResult>;
}

export interface WatchState {
  enabled: boolean;
  watching: number;
  lastEvent?: { ts: number; text: string };
}

export interface Store {
  ready: boolean;
  error: string | null;
  app: AppInfo | null;
  prefs: Prefs;
  targets: TargetView[];
  prompts: PromptMeta[];
  skills: SkillItem[];
  patches: PatchView[];
  mcp: { servers: McpServer[]; targets: McpTarget[]; presetGroups?: McpPresetGroup[] };
  doctor: DoctorReport | null;
  probes: ProbeRecord[];
  watch: WatchState;
  logs: LogEntry[];
  logOpen: boolean;
  status: StatusEvent | null;
  busy: string | null;
  toasts: ToastItem[];

  refresh(): Promise<void>;
  run(label: string, fn: () => Promise<RunResult | void>): Promise<RunResult | void>;
  toast(tone: ToastTone, text: string): void;
  dismissToast(id: number): void;
  setPrefs(patch: Partial<Prefs>): Promise<void>;
  setLogOpen(value: boolean): void;
  toggleWatch(value: boolean): Promise<void>;

  actions: StoreActions;
  promptRead(id: string): Promise<PromptBody | null>;
  promptSave(id: string, text: string): Promise<PromptMeta | null>;
  promptCreate(name: string, text: string): Promise<PromptMeta | null>;
  promptDelete(id: string): Promise<boolean>;
  promptImport(): Promise<PromptMeta | null>;
  skillRead(id: string): Promise<SkillBody | null>;
  skillSave(id: string, text: string): Promise<SkillItem | null>;
  skillToggle(id: string, enabled: boolean): Promise<SkillItem | null>;
  skillCreate(name: string, desc: string): Promise<SkillItem | null>;
  skillDelete(id: string): Promise<boolean>;
  mcpSave(server: McpServer): Promise<McpServer | null>;
  mcpRemove(id: string): Promise<boolean>;
  mcpAddPresets(ids: string[]): Promise<{ added: string[]; skipped: string[] } | null>;
  patchPreview(id: string): Promise<PatchView | null>;
  runDoctor(): Promise<void>;
  exportDoctor(): Promise<{ path: string; content: string } | null>;
  clearLogs(): Promise<void>;
  copyText(text: string): Promise<void>;
  revealPath(path: string): Promise<void>;
}

interface ExecuteOptions<T> {
  success?: (result: T) => string | null;
  refresh?: boolean;
}

const StoreContext = createContext<Store | null>(null);

function isRunResult(value: unknown): value is RunResult {
  return typeof value === "object" && value !== null && "ok" in value && "steps" in value && "action" in value;
}

function fallbackRun(action: RunResult["action"], targetId?: TargetId): RunResult {
  return { ok: false, action, targetId, durationMs: 0, steps: [], log: "", error: "动作未完成" };
}

function mergeLogs(history: LogEntry[], incoming: LogEntry[]): LogEntry[] {
  const unique = new Map<string, LogEntry>();
  for (const entry of [...history, ...incoming]) {
    unique.set(JSON.stringify([entry.ts, entry.scope, entry.level, entry.text]), entry);
  }
  return [...unique.values()].sort((a, b) => a.ts - b.ts).slice(-500);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [app, setApp] = useState<AppInfo | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [targets, setTargets] = useState<TargetView[]>([]);
  const [prompts, setPrompts] = useState<PromptMeta[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [patches, setPatches] = useState<PatchView[]>([]);
  const [mcp, setMcp] = useState<{ servers: McpServer[]; targets: McpTarget[]; presetGroups?: McpPresetGroup[] }>({ servers: [], targets: [] });
  const [doctor, setDoctor] = useState<DoctorReport | null>(null);
  const [probes, setProbes] = useState<ProbeRecord[]>([]);
  const [watch, setWatch] = useState<WatchState>({ enabled: false, watching: 0 });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logOpen, setLogOpenState] = useState(false);
  const [status, setStatus] = useState<StatusEvent | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toastSeq = useRef(0);
  const toastTimers = useRef(new Map<number, number>());
  const operationRef = useRef<string | null>(null);
  const refreshSeq = useRef(0);

  const toast = useCallback((tone: ToastTone, text: string) => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, tone, text }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      toastTimers.current.delete(id);
    }, 3500);
    toastTimers.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: number) => {
    window.clearTimeout(toastTimers.current.get(id));
    toastTimers.current.delete(id);
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const applyBootstrap = useCallback((data: Bootstrap) => {
    setApp(data.app);
    setPrefsState(data.prefs);
    setTargets(data.targets);
    setPrompts(data.library.prompts);
    setPatches(data.patches);
    setMcp(data.mcp);
    setDoctor(data.doctor);
    setWatch(data.watch);
  }, []);

  const appendLog = useCallback((entry: LogEntry) => {
    setLogs((prev) => {
      const next = [...prev, entry];
      return next.length > 500 ? next.slice(next.length - 500) : next;
    });
  }, []);

  const refresh = useCallback(async () => {
    const request = ++refreshSeq.current;
    try {
      const data = await api.bootstrap();
      if (request !== refreshSeq.current) return;
      applyBootstrap(data);
      setError(null);
      const [skillList, probeRecords, logList] = await Promise.allSettled([api.skills(), api.probeList(), api.logs()]);
      if (request !== refreshSeq.current) return;
      if (skillList.status === "fulfilled") setSkills(skillList.value);
      if (probeRecords.status === "fulfilled") setProbes(probeRecords.value);
      if (logList.status === "fulfilled") setLogs((current) => mergeLogs(logList.value, current));
      const failures = [skillList, probeRecords, logList].filter((item) => item.status === "rejected");
      if (failures.length) setError("部分列表未能刷新，请重试");
    } catch (err) {
      if (request === refreshSeq.current) setError(errorText(err));
    }
  }, [applyBootstrap]);

  // 启动：拉取全量数据 + 订阅推送
  useEffect(() => {
    let alive = true;

    const offLog = api.onLog((entry) => {
      appendLog(entry);
    });
    const offStatus = api.onStatus((event) => {
      setStatus(event);
    });
    const offBootstrap = api.onBootstrap((data) => {
      applyBootstrap(data);
    });

    void (async () => {
      try {
        const data = await api.bootstrap();
        if (!alive) return;
        applyBootstrap(data);
        setError(null);
      } catch (err) {
        if (alive) setError(errorText(err));
      }
      try {
        const [skillList, logList, probeRecords] = await Promise.allSettled([api.skills(), api.logs(), api.probeList()]);
        if (!alive) return;
        if (skillList.status === "fulfilled") setSkills(skillList.value);
        if (logList.status === "fulfilled") setLogs((current) => mergeLogs(logList.value, current));
        if (probeRecords.status === "fulfilled") setProbes(probeRecords.value);
        if ([skillList, logList, probeRecords].some((item) => item.status === "rejected")) {
          setError((current) => current ?? "部分列表加载失败，请重试");
        }
      } catch {
        // 技能 / 日志属于次要数据，失败不影响主界面
      } finally {
        if (alive) setReady(true);
      }
    })();

    return () => {
      alive = false;
      offLog();
      offStatus();
      offBootstrap();
    };
  }, [appendLog, applyBootstrap]);

  // 主题 / 强调色 / 密度
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const mode =
        prefs.theme === "system"
          ? window.matchMedia("(prefers-color-scheme: light)").matches
            ? "light"
            : "dark"
          : prefs.theme;
      root.dataset.theme = mode;
      root.style.setProperty("--user-accent", prefs.accent);
      root.style.setProperty("--accent-ink", accentInk(prefs.accent));
      if (mode === "light") root.style.setProperty("--accent-text", accentText(prefs.accent));
      else root.style.removeProperty("--accent-text");
      root.dataset.density = prefs.density;
    };
    apply();
    if (prefs.theme !== "system") return;
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [prefs.theme, prefs.accent, prefs.density]);

  const execute = useCallback(
    async <T,>(label: string, fn: () => Promise<T>, opts?: ExecuteOptions<T>): Promise<T | null> => {
      if (operationRef.current) {
        toast("info", `正在${operationRef.current}，请等待完成`);
        return null;
      }
      operationRef.current = label;
      setBusy(label);
      try {
        const result = await fn();
        const runLike = isRunResult(result);
        if (runLike && !result.ok) {
          const text = result.error ? `${label}失败：${result.error}` : `${label}未通过`;
          appendLog({ ts: Date.now(), level: "error", scope: "ui", text });
          toast("danger", text);
        } else {
          const message = opts?.success
            ? opts.success(result)
            : runLike
              ? `${label}完成 · ${formatDuration(result.durationMs)}`
              : null;
          if (message) toast("ok", message);
        }
        if (opts?.refresh !== false) await refresh();
        return result;
      } catch (err) {
        const text = `${label}失败：${errorText(err)}`;
        appendLog({ ts: Date.now(), level: "error", scope: "ui", text });
        toast("danger", text);
        return null;
      } finally {
        operationRef.current = null;
        setBusy(null);
      }
    },
    [appendLog, refresh, toast],
  );

  const run = useCallback(
    async (label: string, fn: () => Promise<RunResult | void>): Promise<RunResult | void> => {
      const result = await execute(label, fn);
      return result ?? undefined;
    },
    [execute],
  );

  const actions: StoreActions = {
    install: (targetId, promptId) =>
      execute("安装", () => api.install({ targetId, promptId })).then((r) => r ?? fallbackRun("install", targetId)),
    uninstall: (targetId) =>
      execute("卸载", () => api.uninstall(targetId)).then((r) => r ?? fallbackRun("uninstall", targetId)),
    restore: (targetId) =>
      execute("装回原始记忆", () => api.restore(targetId)).then((r) => r ?? fallbackRun("restore", targetId)),
    verify: (targetId) =>
      execute("校验", () => api.verify(targetId)).then((r) => r ?? fallbackRun("verify", targetId)),
    candidates: (targetId) => api.candidates(targetId),
    locate: async (targetId, deep = true) => {
      const res = await api.locate(targetId, { deep });
      await refresh();
      return res;
    },
    pickPoint: async (targetId, pointKey, mode = "file") => {
      const res = await api.pickPath({ targetId, pointKey, mode });
      if (res.canceled) return false;
      toast("ok", "已定位：" + (res.target?.points?.[0]?.path ?? ""));
      await refresh();
      return true;
    },
    setPointPathFile: async (targetId, pointKey, file) => {
      await api.setPointPath({ targetId, pointKey, file });
      toast("ok", "已定位：" + file);
      await refresh();
    },
    clearPoint: async (targetId, pointKey) => {
      await api.setPointPath({ targetId, pointKey, file: "" });
      toast("info", "已清除手动定位");
      await refresh();
    },
    verifyMany: (targetIds, label = "批量校验") => execute(label, async () => {
      const ids = [...new Set(targetIds)];
      const results: RunResult[] = [];
      for (const id of ids) {
        try {
          results.push(await api.verify(id));
        } catch (err) {
          results.push({ ...fallbackRun("verify", id), error: errorText(err) });
        }
      }
      const failed = results.filter((item) => !item.ok).length;
      return {
        ok: ids.length > 0 && failed === 0,
        action: "verify",
        durationMs: results.reduce((sum, item) => sum + item.durationMs, 0),
        steps: results.flatMap((item, index) => {
          const name = targets.find((target) => target.id === ids[index])?.name ?? ids[index];
          return item.steps.length
            ? item.steps.map((step) => ({ ...step, title: `${name} · ${step.title}` }))
            : [{ title: name, ok: item.ok, detail: item.error }];
        }),
        log: results.map((item) => item.log).filter(Boolean).join("\n"),
        error: !ids.length ? "当前筛选下没有可校验的目标" : failed ? `${failed} 个目标校验未通过` : undefined,
      } satisfies RunResult;
    }).then((r) => r ?? fallbackRun("verify")),
    restart: (targetId) =>
      execute("重启客户端", () => api.restart(targetId)).then((r) => r ?? fallbackRun("restore", targetId)),
    skillSync: (targetId) =>
      execute("同步技能", () => api.skillSync(targetId)).then((r) => r ?? fallbackRun("sync", targetId)),
    mcpApply: (targetId) =>
      execute("写入 MCP 配置", () => api.mcpApply(targetId)).then((r) => r ?? fallbackRun("apply")),
    probeCreate: (targetId, pointKey) =>
      execute("生成送达探针", () => api.probeCreate({ targetId, pointKey })).then((r) => r ?? fallbackRun("install", targetId)),
    probeCheck: async (token, answer) => {
      const rec = await execute("核对送达探针", () => api.probeCheck({ token, answer }));
      if (rec?.checked) {
        const v = rec.checked.verdict;
        toast(v.hit ? "ok" : "danger", v.hit ? "探针命中：" + v.detail : "探针未命中：" + v.detail);
      }
    },
    probeRevoke: async (token) => {
      await execute("撤销送达探针", () => api.probeRevoke({ token }), { success: () => "已撤掉探针" });
    },
    patchApply: (id) => execute("应用补丁", () => api.patchApply(id)).then((r) => r ?? fallbackRun("apply")),
    patchRevert: (id) => execute("还原补丁", () => api.patchRevert(id)).then((r) => r ?? fallbackRun("revert")),
  };

  const promptRead = useCallback(
    async (id: string): Promise<PromptBody | null> => {
      try {
        return await api.promptRead(id);
      } catch (err) {
        toast("danger", `读取指令失败：${errorText(err)}`);
        return null;
      }
    },
    [toast],
  );

  const promptSave = useCallback(
    async (id: string, text: string): Promise<PromptMeta | null> => {
      const meta = await execute("保存指令", () => api.promptWrite(id, text), {
        success: (item) => `已保存 · ${item.chars.toLocaleString("zh-CN")} 字`,
        refresh: false,
      });
      if (meta) setPrompts((prev) => prev.map((item) => (item.id === meta.id ? meta : item)));
      return meta;
    },
    [execute],
  );

  const promptCreate = useCallback(
    async (name: string, text: string): Promise<PromptMeta | null> => {
      const meta = await execute("新建指令", () => api.promptCreate(name, text), {
        success: (item) => `已新建「${item.name}」`,
        refresh: false,
      });
      if (meta) setPrompts((prev) => [meta, ...prev]);
      return meta;
    },
    [execute],
  );

  const promptDelete = useCallback(
    async (id: string): Promise<boolean> => {
      const result = await execute("删除指令", () => api.promptDelete(id), {
        success: () => "已删除",
        refresh: false,
      });
      if (result?.ok) setPrompts((prev) => prev.filter((item) => item.id !== id));
      return Boolean(result?.ok);
    },
    [execute],
  );

  const promptImport = useCallback(async (): Promise<PromptMeta | null> => {
    const meta = await execute("导入指令", () => api.promptImport(), {
      success: (item) => (item ? `已导入「${item.name}」` : null),
      refresh: false,
    });
    if (meta) setPrompts((prev) => [meta, ...prev]);
    else if (meta === null) toast("info", "没有选择文件，导入已取消");
    return meta;
  }, [execute, toast]);

  const skillRead = useCallback(
    async (id: string): Promise<SkillBody | null> => {
      try {
        return await api.skillRead(id);
      } catch (err) {
        toast("danger", `读取技能失败：${errorText(err)}`);
        return null;
      }
    },
    [toast],
  );

  const skillSave = useCallback(
    async (id: string, text: string): Promise<SkillItem | null> => {
      const item = await execute("保存技能", () => api.skillWrite(id, text), {
        success: (next) => `已保存「${next.name}」`,
        refresh: false,
      });
      if (item) setSkills((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      return item;
    },
    [execute],
  );

  const skillToggle = useCallback(
    async (id: string, enabled: boolean): Promise<SkillItem | null> => {
      const item = await execute("切换技能", () => api.skillToggle(id, enabled), {
        success: (next) => `${next.name}${next.enabled ? "已启用" : "已停用"}`,
        refresh: false,
      });
      if (item) setSkills((prev) => prev.map((entry) => (entry.id === item.id ? item : entry)));
      return item;
    },
    [execute],
  );

  const skillCreate = useCallback(
    async (name: string, desc: string): Promise<SkillItem | null> => {
      const item = await execute("新建技能", () => api.skillCreate(name, desc), {
        success: (next) => `已新建「${next.name}」`,
        refresh: false,
      });
      if (item) setSkills((prev) => [item, ...prev]);
      return item;
    },
    [execute],
  );

  const skillDelete = useCallback(
    async (id: string): Promise<boolean> => {
      const result = await execute("删除技能", () => api.skillDelete(id), {
        success: () => "已删除",
        refresh: false,
      });
      if (result?.ok) setSkills((prev) => prev.filter((item) => item.id !== id));
      return Boolean(result?.ok);
    },
    [execute],
  );

  const mcpSave = useCallback(
    async (server: McpServer): Promise<McpServer | null> => {
      const saved = await execute("保存 MCP 服务器", () => api.mcpSave(server), {
        success: (item) => `已保存「${item.name}」`,
        refresh: false,
      });
      if (saved) {
        setMcp((prev) => ({
          ...prev,
          servers: prev.servers.some((item) => item.id === saved.id)
            ? prev.servers.map((item) => (item.id === saved.id ? saved : item))
            : [...prev.servers, saved],
        }));
      }
      return saved;
    },
    [execute],
  );

  const mcpRemove = useCallback(
    async (id: string): Promise<boolean> => {
      const result = await execute("删除 MCP 服务器", () => api.mcpRemove(id), {
        success: () => "已删除",
        refresh: false,
      });
      if (result?.ok) setMcp((prev) => ({ ...prev, servers: prev.servers.filter((item) => item.id !== id) }));
      return Boolean(result?.ok);
    },
    [execute],
  );

  const mcpAddPresets = useCallback(
    async (ids: string[]) => {
      const res = await execute("添加 MCP 预设", () => api.mcpAddPresets(ids), {
        success: (r) =>
          r && r.added.length ? `已加入 ${r.added.join("、")}（记得点「下发」）` : "没有新增条目",
        refresh: true,
      });
      return res ?? null;
    },
    [execute],
  );

  const patchPreview = useCallback(
    async (id: string): Promise<PatchView | null> => {
      const view = await execute("预览补丁", () => api.patchPreview(id), {
        success: (item) => `锚点命中 ${item.fromTotal} 处，等长补位${item.anchors.every((a) => a.padOk) ? "可用" : "有风险"}`,
        refresh: false,
      });
      if (view) setPatches((prev) => prev.map((item) => (item.id === view.id ? view : item)));
      return view;
    },
    [execute],
  );

  const runDoctor = useCallback(async () => {
    const report = await execute("重新诊断", () => api.doctor(), {
      success: (next) => `诊断完成 · ${next.checks.length} 项检查 · ${formatDuration(next.durationMs)}`,
      refresh: false,
    });
    if (report) setDoctor(report);
  }, [execute]);

  const exportDoctor = useCallback(async (): Promise<{ path: string; content: string } | null> => {
    try {
      const result = await api.doctorExport();
      toast("ok", `报告已导出：${result.path}`);
      return result;
    } catch (err) {
      toast("danger", `导出失败：${errorText(err)}`);
      return null;
    }
  }, [toast]);

  const clearLogs = useCallback(async () => {
    try {
      await api.clearLogs();
      setLogs([]);
      toast("ok", "日志已清空");
    } catch (err) {
      toast("danger", `清空失败：${errorText(err)}`);
    }
  }, [toast]);

  const copyText = useCallback(
    async (text: string) => {
      try {
        await api.copy(text);
        toast("ok", "已复制");
      } catch (err) {
        toast("danger", `复制失败：${errorText(err)}`);
      }
    },
    [toast],
  );

  const revealPath = useCallback(
    async (path: string) => {
      try {
        await api.revealPath(path);
      } catch (err) {
        toast("danger", `打开失败：${errorText(err)}`);
      }
    },
    [toast],
  );

  const setPrefs = useCallback(
    async (patch: Partial<Prefs>) => {
      setPrefsState((prev) => ({ ...prev, ...patch }));
      try {
        const next = await api.setPrefs(patch);
        setPrefsState(next);
      } catch (err) {
        toast("danger", `保存偏好失败：${errorText(err)}`);
        void refresh();
      }
    },
    [refresh, toast],
  );

  const setLogOpen = useCallback((value: boolean) => {
    setLogOpenState(value);
  }, []);

  const toggleWatch = useCallback(
    async (value: boolean) => {
      try {
        const result = await api.setWatch(value);
        setWatch((prev) => ({ ...prev, enabled: result.enabled }));
        toast("ok", result.enabled ? "守护已开启" : "守护已关闭");
      } catch (err) {
        toast("danger", `切换守护失败：${errorText(err)}`);
      }
    },
    [toast],
  );

  const value: Store = {
    ready,
    error,
    app,
    prefs,
    targets,
    prompts,
    skills,
    patches,
    mcp,
    doctor,
    probes,
    watch,
    logs,
    logOpen,
    status,
    busy,
    toasts,
    refresh,
    run,
    toast,
    dismissToast,
    setPrefs,
    setLogOpen,
    toggleWatch,
    actions,
    promptRead,
    promptSave,
    promptCreate,
    promptDelete,
    promptImport,
    skillRead,
    skillSave,
    skillToggle,
    skillCreate,
    skillDelete,
    mcpSave,
    mcpRemove,
    mcpAddPresets,
    patchPreview,
    runDoctor,
    exportDoctor,
    clearLogs,
    copyText,
    revealPath,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore 必须在 StoreProvider 内使用");
  return store;
}
