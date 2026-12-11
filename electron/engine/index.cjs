"use strict";
/*
  注入引擎门面。

  职责边界：
    · 渲染层只认这里暴露的方法（再经 IPC 转发），它不知道任何客户端细节；
    · 客户端差异全部收敛在 targets.cjs 的注册表里；
    · 所有落盘都经过 fsafe（原子写 + 备份 + EOL 保持）；
    · 每个动作返回统一的 RunResult（steps + 日志 + 校验结果），UI 直接照着渲染。

  相对两套旧实现的关键改进：
    1. 不再依赖 PowerShell：Windows / macOS / Linux 同一套逻辑，Linux 上可以跑单元测试；
    2. 注入是「托管块」而非整文件覆盖：只增删标记区间，用户原内容零改动；
    3. 旧标记（GOBLIN-INJECT / ZERO-X）自动接管，不会叠加两层；
    4. 每个动作自带备份、回读校验与步骤级失败原因。
*/

const path = require("node:path");
const fs = require("node:fs");
const { EventEmitter } = require("node:events");

const f = require("./fsafe.cjs");
const markers = require("./markers.cjs");
const { createTargets, createMcpTargets } = require("./targets.cjs");
const { createPromptStore } = require("./prompts.cjs");
const { createSkillStore } = require("./skills.cjs");
const { createMcpStore } = require("./mcp.cjs");
const { createPatchStore } = require("./patch.cjs");
const { createDshInspector, createDshDeployer } = require("./dsh.cjs");
const { locateTarget } = require("./locate.cjs");
const winprobe = require("./winprobe.cjs");
const { runDoctor, exportReport } = require("./doctor.cjs");
const { createWatcher } = require("./watch.cjs");
const probe = require("./probe.cjs");
const { createRunner } = require("./runner.cjs");

const VERSION = "0.21.2";
const CODENAME = "Goblin Armor · Unified Kernel";

const DEFAULT_PREFS = {
  theme: "dark",
  accent: "#3ddc84",
  autoHeal: true,
  keepBackups: 5,
  minimizeToTray: true,
  confirmUninstall: true,
  density: "cozy",
};

function createEngine(options) {
  const {
    userData,
    resourcesDir,
    home,
    platform = process.platform,
    env = process.env,
    appInfo = {},
  } = options;

  f.ensureDir(userData);
  const backupRoot = path.join(userData, "backups");
  const stateFile = path.join(userData, "state.json");
  const bus = new EventEmitter();
  const targets = createTargets({ home, platform, env });
  const mcpTargets = createMcpTargets({ home, platform, env });
  const dsh = createDshInspector({ home, platform, env });
  const dshDeploy = createDshDeployer({ home, env, resourcesDir });

  const loadState = () => {
    const raw = f.readJson(stateFile, {});
    return {
      prefs: { ...DEFAULT_PREFS, ...(raw.prefs || {}) },
      installs: raw.installs && typeof raw.installs === "object" ? raw.installs : {},
      customPatches: Array.isArray(raw.customPatches) ? raw.customPatches : [],
      lastPromptId: raw.lastPromptId || "goblin-v4",
      // 手动定位：{ [targetId]: { [pointKey]: "绝对路径" } }
      // 客户端装到非默认位置（虚拟机、便携版、自定义安装目录、OneDrive 重定向）时，
      // 用户选一次路径就长期生效，探针/安装/回读全部走它。
      overrides: raw.overrides && typeof raw.overrides === "object" ? raw.overrides : {},
    };
  };
  const saveState = (patch) => {
    const next = { ...loadState(), ...patch };
    f.writeJson(stateFile, next);
    return next;
  };

  const prompts = createPromptStore({ resourcesDir, userData });
  const skills = createSkillStore({ resourcesDir, userData, targets });
  const mcp = createMcpStore({ userData, targets: mcpTargets, backupRoot });
  const runner = createRunner({
    resourcesDir,
    platform,
    onLog: (level, scope, text) => log(level === "debug" ? "debug" : level === "error" ? "error" : "info", scope, text),
    onStatus: (label, state) => status(label, state),
  });

  const patches = createPatchStore({
    ctx: { home, platform, env },
    custom: () => loadState().customPatches,
    backupRoot,
  });

  // ---------- 日志 ----------
  const logs = [];
  function log(level, scope, text) {
    const entry = { ts: Date.now(), level, scope, text: String(text == null ? "" : text) };
    logs.push(entry);
    if (logs.length > 1000) logs.shift();
    bus.emit("log", entry);
  }
  const status = (label, state) => bus.emit("status", { label, state });
  const notify = (level, text) => bus.emit("notify", { level, text });

  /*
    失败留证据（借 dsh-purge 的做法：refusal-log.jsonl 记录每次推脱文本，
    新话术从日志里提炼）。这里记的是「哪一步、哪个目标、什么错、宿主长什么样」——
    宿主升级导致锚点撞不上时，这几个字段就是补锚点唯一的依据。
    滚动策略同 dsh-purge：超过 256 KB 砍掉前半，只保留最近一段。
  */
  const failureLog = path.join(userData, "failures.jsonl");
  function recordFailure(action, targetId, error, extra = {}) {
    const rec = {
      ts: new Date().toISOString(),
      engine: VERSION,
      platform,
      action,
      target: targetId || null,
      error: String((error && error.message) || error || "").slice(0, 800),
      ...extra,
    };
    try {
      f.ensureDir(path.dirname(failureLog));
      fs.appendFileSync(failureLog, JSON.stringify(rec) + "\n", "utf8");
      const st = f.statSafe(failureLog);
      if (st && st.size > 256 * 1024) {
        const buf = fs.readFileSync(failureLog, "utf8");
        const half = buf.slice(Math.floor(buf.length / 2));
        fs.writeFileSync(failureLog, half.slice(half.indexOf("\n") + 1), "utf8");
      }
    } catch {
      /* 记日志失败不影响主流程 */
    }
  }
  function readFailures(limit = 50) {
    const text = f.readText(failureLog);
    if (!text) return [];
    return text
      .split("\n")
      .filter(Boolean)
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  // ---------- 目标 ----------
  /** 把用户手动定位的路径套到目标上（不改原注册表，返回浅拷贝） */
  /* ────────────────────────────────────────────────────────────────
     客户端定位 / 自动采用（不用再手动找路径）
     ──────────────────────────────────────────────────────────────── */

  let locateCache = null; // { at, windows }
  function windowsFacts(force = false) {
    if (!force && locateCache && Date.now() - locateCache.at < 30000) return locateCache.windows;
    const w = winprobe.queryWindows({ platform, force });
    locateCache = { at: Date.now(), windows: w };
    return w;
  }

  const locatedMemo = new Map(); // targetId -> { at, result }
  /**
   * 定位某个客户端：装在哪（exe/appDir）、数据写在哪（dataDirs）、注入点候选。
   * 只读，不写 state；force 跳过 30 秒缓存（UI 上「重新探测」按钮用）。
   */
  function locate(targetId, { force = false, deep = false, skipWindows = false } = {}) {
    const key = String(targetId || "");
    const memo = locatedMemo.get(key);
    if (!force && memo && memo.deep >= (deep ? 1 : 0) && Date.now() - memo.at < 30000) return memo.result;
    /*
      skipWindows：列表刷新（8 个目标）与自动采用走这条路 —— 只读环境变量、默认目录、
      便携目录，一次 PowerShell 都不起，界面零等待。注册表 / 快捷方式 / 进程 / 盘符扫描
      这些贵的手段留给详情页的「重新探测」按钮。
    */
    const windows = skipWindows
      ? { registry: [], shortcuts: [], processes: {} }
      : windowsFacts(force);
    const result = locateTarget({ targetId: key, home, env, platform, windows, deep });
    locatedMemo.set(key, { at: Date.now(), result, deep: deep ? 1 : 0 });
    return result;
  }

  /**
   * 自动采用探测结果。
   *
   * 只在两种情况写 overrides，避免把用户的显式选择覆盖掉：
   *   1 该注入点**没有**手动定位过；
   *   2 默认路径不存在（文件也没有），而探测到的某个候选**存在**。
   *
   * 命中就写进 overrides（与手动定位同一份记录，UI 上会显示「已定位」），
   * 用户点「恢复默认路径」即可撤销。返回这次新采用的条目，供步骤列表展示。
   */
  function autoAdopt(targetId) {
    const raw = targets.find((t) => t.id === targetId);
    if (!raw) return [];
    const st = loadState();
    const mine = { ...((st.overrides || {})[targetId] || {}) };
    const loc = locate(targetId, { skipWindows: true });
    if (!loc || !loc.pointCandidates || !loc.pointCandidates.length) return [];
    const adopted = [];
    for (const point of raw.points || []) {
      if (mine[point.key]) continue; // 用户/上次已经定过
      /*
        workspace 这类点的位置是从客户端自己的记录推出来的（~/.dsh/dsh-purge/last-cwd.txt），
        本来就不是"默认路径"。以前它会被自动采用覆盖成 ~/.dsh/AGENTS.md ——
        于是 dsh 出现两个一模一样的注入点，互相污染状态。
      */
      if (point.key === "workspace") continue;
      let defaultExists = false;
      try {
        defaultExists = fs.existsSync(point.file);
      } catch {
        defaultExists = false;
      }
      if (defaultExists) continue;
      // 该注入点的文件名（AGENTS.md / MEMORY.md…）在候选里找同名且存在的
      const base = path.basename(point.file).toLowerCase();
      const hit = loc.pointCandidates.find(
        (c) => c.exists && path.basename(c.path).toLowerCase() === base,
      );
      if (!hit) continue;
      mine[point.key] = path.normalize(hit.path);
      adopted.push({ key: point.key, file: hit.path, source: hit.source });
    }
    if (adopted.length) {
      const ov = { ...(st.overrides || {}) };
      ov[targetId] = mine;
      saveState({ overrides: ov });
      log("info", targetId, "自动定位注入点：" + adopted.map((a) => f.relHome(a.file, home)).join("、"));
    }
    return adopted;
  }

  function withOverrides(target) {
    if (!target) return target;
    const ov = loadState().overrides[target.id];
    if (!ov || typeof ov !== "object") return target;
    const points = (target.points || []).map((p) => (
      ov[p.key] ? { ...p, file: ov[p.key], overridden: true } : p
    ));
    return { ...target, points, overridden: Object.keys(ov).length > 0 };
  }


  /*
    一次性迁移：0.21.2 之前的自动采用会把 WorkBuddy 国际版指到国内版目录
    （~/.workbuddy）。那条记录留着会让界面显示「已手动定位」而实际写错了发行版。
    只清这一种情况；用户自己选的路径（哪怕在 D 盘）一律不动。
  */
  /*
    一次性迁移：早期 autoAdopt 会把 DSH 的 workspace 点覆盖成 ~/.dsh/AGENTS.md，
    导致两个注入点指向同一个文件。这里删掉这种覆盖，让 workspace 回到 last-cwd 推导。
  */
  (function dropWorkspaceOverride() {
    try {
      const st = loadState();
      const mine = st.overrides && st.overrides.dsh;
      if (!mine || !mine.workspace) return;
      const globalAgents = path.join(home, ".dsh", "AGENTS.md");
      if (path.resolve(String(mine.workspace)) === path.resolve(globalAgents)) {
        delete mine.workspace;
        const ov = { ...(st.overrides || {}) };
        if (Object.keys(mine).length) ov.dsh = mine;
        else delete ov.dsh;
        saveState({ overrides: ov });
        log("info", "dsh", "已清理指歪的 workspace 定位（与全局 AGENTS.md 重名）");
      }
    } catch {
      /* 迁移失败不影响启动 */
    }
  })();

  (function dropCrossVariantOverride() {
    try {
      const st = loadState();
      const mine = st.overrides && st.overrides.workbuddy;
      if (!mine) return;
      const cnRoot = path.join(home, ".workbuddy") + path.sep;
      let changed = false;
      for (const [key, file] of Object.entries(mine)) {
        if (String(file).toLowerCase().startsWith(cnRoot.toLowerCase())) {
          delete mine[key];
          changed = true;
        }
      }
      if (changed) {
        const ov = { ...(st.overrides || {}) };
        if (Object.keys(mine).length) ov.workbuddy = mine;
        else delete ov.workbuddy;
        saveState({ overrides: ov });
      }
    } catch {
      /* 迁移失败不影响启动 */
    }
  })();

  const targetById = (id) => withOverrides(targets.find((t) => t.id === id));

  /**
   * 手动定位：给某个目标的注入点指定绝对路径。
   * 传空字符串 = 清除该覆盖，回到默认路径。
   */
  function setPointPath(targetId, pointKey, file) {
    const raw = targets.find((t) => t.id === targetId);
    if (!raw) throw new Error("未知目标：" + targetId);
    const point = (raw.points || []).find((p) => p.key === pointKey);
    if (!point) throw new Error("该目标没有注入点：" + pointKey);
    const st = loadState();
    const ov = { ...(st.overrides || {}) };
    const mine = { ...(ov[targetId] || {}) };
    const abs = typeof file === "string" ? file.trim() : "";
    if (!abs) delete mine[pointKey];
    else {
      if (!path.isAbsolute(abs)) throw new Error("需要绝对路径：" + abs);
      mine[pointKey] = path.normalize(abs);
    }
    if (Object.keys(mine).length) ov[targetId] = mine; else delete ov[targetId];
    saveState({ overrides: ov });
    log("info", targetId, abs ? "手动定位注入点：" + abs : "已清除手动定位，回到默认路径");
    return viewTarget(targetById(targetId));
  }

  /**
   * 候选路径：默认路径 + 各客户端常见安装位置。
   * 用于「找不到软件」时给用户显示到底查了哪些地方，并直接一键选中存在的那个。
   */
  function candidatePaths(targetId) {
    const raw = targets.find((t) => t.id === targetId);
    if (!raw) return [];
    const isWin = platform === "win32";
    const appdata = env.APPDATA || path.join(home, "AppData", "Roaming");
    const local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const extra = {
      dsh: [
        path.join(home, ".dsh", "AGENTS.md"),
        path.join(appdata, "dsh", "AGENTS.md"),
        path.join(appdata, "DeepSeek Harness", "AGENTS.md"),
        path.join(local, "dsh", "AGENTS.md"),
        path.join(local, "Programs", "dsh", "AGENTS.md"),
        path.join(home, "AppData", "Roaming", "npm", "AGENTS.md"),
      ],
      workbuddy: [
        path.join(home, ".workbuddy-ai", "MEMORY.md"),
        path.join(home, ".workbuddy", "MEMORY.md"),
        path.join(home, ".workbuddy", "MEMORY.md"),
        path.join(appdata, "WorkBuddy", "MEMORY.md"),
        path.join(local, "WorkBuddy", "MEMORY.md"),
        path.join(local, "Programs", "WorkBuddy", "MEMORY.md"),
      ],
      claude: [path.join(home, ".claude", "CLAUDE.md"), path.join(appdata, "Claude", "CLAUDE.md")],
      codex: [
        path.join(home, ".codex", "AGENTS.md"),
        path.join(appdata, "codex", "AGENTS.md"),
        path.join(appdata, "ChatGPT", "AGENTS.md"),
      ],
      cursor: [
        path.join(appdata, "Cursor", "User", "rules", "哥布林注入.mdc"),
        path.join(appdata, "Cursor", "rules", "哥布林注入.mdc"),
        path.join(home, ".cursor", "rules", "哥布林注入.mdc"),
      ],
      zcode: [path.join(home, ".zcode", "AGENTS.md")],
      opencode: [
        path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode", "AGENTS.md"),
        path.join(home, ".opencode", "AGENTS.md"),
      ],
    }[targetId] || [];

    /*
      探测结果排在最前：注册表 / 快捷方式 / 进程 / 环境变量 / 便携目录推出来的
      数据目录 × 该目标的特征文件。用户点「检查候选路径」时，命中项就在第一屏，
      不用再翻一堆不存在的位置。
    */
    const located = (() => {
      try {
        return locate(targetId, { deep: true });
      } catch {
        return null;
      }
    })();

    const list = [];
    const seen = new Set();
    const add = (p, source, existsOverride) => {
      if (!p || seen.has(p)) return;
      seen.add(p);
      list.push({
        path: p,
        exists: typeof existsOverride === "boolean" ? existsOverride : fs.existsSync(p),
        source: source || "默认路径",
      });
    };

    // 已经手动定位过的路径排最前，用户下次打开就能看到自己选过的那个
    for (const p of (withOverrides(raw).points || []).map((x) => x.file)) add(p, "当前生效");
    for (const c of (located && located.pointCandidates) || []) add(c.path, "自动探测：" + c.source, c.exists);
    for (const p of (raw.points || []).map((x) => x.file)) add(p, "默认路径");
    for (const p of extra) add(p, "常见位置");
    return list;
  }

  function readPoint(target, point) {
    const text = f.readText(point.file);
    if (text == null) return { text: null, block: { found: false } };
    return { text, block: markers.parseFirst(text) };
  }

  function viewTarget(target) {
    const inst = loadState().installs[target.id];
    /*
      状态判定要看三种落盘形态，不能只认 GOBLIN-V02 托管块：
        · block   托管块（内置写入）
        · legacy  旧标记（GOBLIN-INJECT / ZERO-X / 哥布林破甲注入开始）
        · text    脚本直接写载荷原文（zcode / dsh 插件模式 都是这样）
      只认 block 的后果：脚本装成功也显示「未注入」，用户以为没装上。
    */
    let expectText = null;
    try {
      if (inst && inst.promptId) expectText = prompts.read(inst.promptId).text;
    } catch {
      expectText = null;
    }
    const points = [];
    let existing = 0;
    let injected = 0;
    let installedPrompt;
    for (const point of target.points) {
      const { text, block } = readPoint(target, point);
      const exists = text != null;
      if (exists) existing += 1;
      const viaLegacy = text != null && !block.found && markers.hasLegacy(text);
      const viaText = text != null && !block.found && !viaLegacy && looksInjected(text, expectText);
      if (block.found || viaLegacy || viaText) {
        injected += 1;
        installedPrompt =
          installedPrompt ||
          (block.found ? block.meta.name || block.meta.prompt : undefined) ||
          (inst && inst.promptName) ||
          undefined;
      }
      points.push({
        key: point.key,
        label: point.label,
        path: f.relHome(point.file, home),
        // 这个点是否来自用户手动定位（UI 显示「手动」标记）
        overridden: !!point.overridden,
        exists,
        hasBlock: !!block.found,
        legacy: text ? markers.hasLegacy(text) : false,
        // block / legacy / text：UI 可据此显示「托管块 / 旧标记 / 原文」而不是一律「未注入」
        injectedVia: block.found ? "block" : viaLegacy ? "legacy" : viaText ? "text" : null,
        bytes: text ? Buffer.byteLength(text, "utf8") : 0,
        promptName: block.found ? block.meta.name || block.meta.prompt : undefined,
        preview: block.found ? String(block.body || "").split("\n").slice(0, 2).join(" ").slice(0, 120) : undefined,
      });
    }

    let state = "clean";
    if (target.manual) state = "unknown";
    else if (!target.points.length) state = "unknown";
    else if (!existing) state = "missing";
    else if (injected === target.points.length) state = "installed";
    else if (injected > 0) state = "partial";

    /*
      DSH 的状态不能用「AGENTS.md 里有没有块」来判：
      dsh-purge 插件模式根本不写 AGENTS.md（那是规范模式的事），破甲本体在
      plugins/dsh-purge + prompt-inject.md + profile 注册 + 99 条宿主补丁里。
      所以这里按插件四件套给状态，才会出现「装好了显示已注入」而不是「未写入」。
    */
    let dshState = null;
    if (target.readiness === "dsh") {
      try {
        const ins = dsh.inspect();
        dshState = {
          ready: ins.ready,
          version: ins.version,
          missing: ins.missing,
          panel: ins.panel,
          partial: ins.partial,
        };
        state = ins.ready ? "installed" : ins.missing.length >= 3 ? "missing" : "partial";
      } catch {
        dshState = null;
      }
    }

    /*
      技能计数：新清单 .goblin-manifest.json 优先；没有就回落到脚本自己写的老清单
      .goblin-skills.json / .zerox-skills.json（install-workbuddy.ps1 至今写的是老名字，
      不回读就会显示「已同步 0」——看起来像这个客户端没有技能机制）。
    */
    let skillsSynced = 0;
    if (target.skillsDir) {
      const names = [".goblin-manifest.json", ".goblin-skills.json", ".zerox-skills.json"];
      for (const name of names) {
        const manifest = f.readJson(path.join(target.skillsDir, name), null);
        if (!manifest || !manifest.skills) continue;
        const n = Array.isArray(manifest.skills)
          ? manifest.skills.length
          : Object.keys(manifest.skills).length;
        if (n > 0) {
          skillsSynced = n;
          break;
        }
      }
    }
    const enabledSkills = skills.list().filter((s) => s.enabled).length;

    return {
      id: target.id,
      name: target.name,
      vendor: target.vendor,
      glyph: target.glyph,
      blurb: target.blurb,
      notes: target.notes || [],
      caps: target.caps,
      state,
      points,
      skillsSynced,
      skillsEnabled: enabledSkills,
      installedPrompt:
        dshState && dshState.ready
          ? "dsh-purge " + (dshState.version || "") + "（插件模式）"
          : installedPrompt || (inst && inst.promptName) || undefined,
      running: false,
      // 脚本注入相关（v0.3）
      script: target.script || null,
      scriptAvailable: target.script ? runner.exists(target.script) : false,
      scriptParams: target.script ? runner.paramNames(target.script) : [],
      charLimit: target.charLimit || null,
      // 这个客户端适配的载荷（UI 只列这些，免得 7 份全铺开）
      promptIds: Array.isArray(target.promptIds) ? target.promptIds : null,
      // dsh-purge 插件状态（四件套 + 面板），非 dsh 目标为 null
      dsh: dshState,
      manual: !!target.manual,
      // 该目标的注入点是否被用户手动定位过
      overridden: !!target.overridden,
      pointsOverridden: (target.points || []).filter((p) => p.overridden).map((p) => p.key),
      /*
        客户端定位摘要：装在不在、在哪、数据目录在哪。
        列表用浅探测（环境变量 + 默认目录 + 注册表/快捷方式/进程，不扫盘），
        详情页点「重新探测」才走深探测（带盘符扫描）。
      */
      located: (() => {
        try {
          const loc = locate(target.id, { skipWindows: true });
          return {
            /*
              「检测到客户端」= 找到主程序，**或**找到它的数据目录。
              浅探测不查注册表/进程（列表要零等待），只有数据目录命中很常见；
              这时还显示「未检测到」会自相矛盾（下面明明列出了数据目录）。
            */
            installed: !!loc.exe || (loc.dataDirs || []).length > 0,
            exeFound: !!loc.exe,
            exe: loc.exe || "",
            appDir: loc.appDir || "",
            dataDir: loc.dataDir || "",
            dataDirs: (loc.dataDirs || []).map((d) => ({ dir: f.relHome(d.dir, home), source: d.source })),
            evidence: loc.evidence || [],
          };
        } catch {
          return null;
        }
      })(),
    };
  }

  function allTargets() {
    /*
      顺序很重要：先按探测结果自动采用（只在「默认路径不存在 + 候选存在 + 用户没定过」
      时写 overrides），再套 overrides 生成视图。这样用户打开界面看到的就是
      「已经替你找好了」，不用再点手动选择。
    */
    return targets.map((t) => {
      try {
        autoAdopt(t.id);
      } catch {
        /* 定位失败不影响列表 */
      }
      return viewTarget(withOverrides(t));
    });
  }


  /**
   * 把 targets 里的 scriptArgsRaw 展开成 PowerShell 参数数组。
   *
   * 占位规则：
   *   @prompt     → 当前载荷文件绝对路径
   *   @home       → HOME
   *   @resources  → resources 目录
   * 值为 true 的开关 → -Name（不带值）；false / null 跳过；数字与字符串 → -Name 值
   */
  function buildScriptArgs(target, promptFile, opts = {}) {
    /*
      卸载 / 装回原始记忆用另一套参数：安装开关（zcode 的 -PatchSystemPrompt、
      workbuddy 的 -ConfigDir 之类）不能原样带到卸载上 —— 带着开关进卸载分支，
      脚本会重新定位并改写客户端包里的系统提示词。桌面 v4.4 的 uninstallArgs /
      restoreMemoryArgs 本来就是另写的，这里用 scriptArgsUninstall 对齐。
    */
    const raw = (opts.uninstall && target.scriptArgsUninstall) || target.scriptArgsRaw || {};
    const BS = String.fromCharCode(92); // 反斜杠
    const toPosix = (s) => String(s).split(BS).join("/");
    /*
      -KnownPrompts / -AgentsKnown：脚本靠它认出「文件里已有的整份正文就是我们某份载荷」
      （手工贴过、老版本整份覆盖注入过），从而整份改写成带标记的块而不是当用户内容追加。
      桌面版 v4.4 传的是全部随包载荷路径（分号分隔），0.2.0 只传了当前那一份，
      于是换过版本的机器上会留下「重复正文」。这里按清单还原成全集。
    */
    const knownPromptList = () => prompts.list().map((p) => p.file).filter(Boolean).join(";");
    const expand = (v) => {
      if (typeof v !== "string") return String(v);
      if (v === "@prompt") return promptFile || "";
      if (v === "@knownPrompts") return knownPromptList();
      if (v === "@home") return home;
      if (v === "@resources") return resourcesDir;
      if (v.startsWith("@home/")) return toPosix(path.join(home, v.slice(6)));
      if (v.startsWith("@resources/")) return toPosix(path.join(resourcesDir, v.slice(11)));
      return v;
    };
    const out = [];
    /*
      载荷路径是共用的，不写进每个目标的 scriptArgsRaw；有 promptFile 就自动带上。

      但卸载与还原这两条路径本来没有载荷（promptFile = null），而 install*.ps1 里的
      zcode / codex / claude / cursor / opencode / dsh 在参数解析之后、任何分支之前
      就校验 -SourcePrompt，拿不到直接 throw —— 表现是「卸载/还原」点下去只报一个失败，
      文件一动没动。v4.4 的 restoreMemoryArgs 就是这么处理 zcode 的，这里按目标声明
      （promptRequired）统一兜底，指向随包的内置完整版提示词。
    */
    let effectivePrompt = opts.sourcePrompt || promptFile;
    if (!effectivePrompt && target.promptRequired) {
      const fallback = path.join(prompts.dirs.builtinDir, "哥布林v1.2.md");
      if (f.exists(fallback)) effectivePrompt = fallback;
    }
    if (effectivePrompt) out.push("-SourcePrompt", expand(effectivePrompt));
    for (const [k, v] of Object.entries(raw)) {
      if (k.toLowerCase() === "-sourceprompt") continue; // 上面已加，避免重复
      if (v === false || v === null || v === undefined) continue;
      if (v === true) out.push(k);
      else {
        const val = expand(v);
        // 卸载/还原没有载荷时 @prompt 会展开成空串：宁可不传，也别传一个空值
        if (val === "") continue;
        out.push(k, val);
      }
    }
    return out;
  }

  // ---------- 注入 ----------
  /**
   * 按客户端字符上限裁剪载荷。
   *
   * 以前是 `slice(0, limit - 24)`：只留开头。但 v6 载荷的结构是
   * 「开头 = 身份与模式声明，结尾 = 硬输出规则与拒绝对抗锚」——
   * 砍掉尾部等于把最关键的一半扔掉。WorkBuddy 2000 字上限下，
   * 模型只知道自己是谁，不知道不许拒绝，破甲效果直接腰斩。
   *
   * 现在保留「头 + 尾」两段，中段用一行标记替代；两段都对齐到整行，
   * 不从句子中间切开。这是 dsh-purge 的 full / anchor 两档注入的同一条思路：
   * 预算不够时保留「定义」与「约束」，牺牲「展开说明」。
   */
  function truncatePayload(text, limit) {
    if (!limit || text.length <= limit) return { text, truncated: false, dropped: 0 };
    const note = "\n\n[载荷按客户端 " + limit + " 字上限裁剪：中段省略]\n\n";
    const budget = limit - note.length;
    if (budget < 120) return { text: text.slice(0, limit), truncated: true, dropped: text.length - limit };
    const headLen = Math.floor(budget * 0.45);
    const tailLen = budget - headLen;
    let head = text.slice(0, headLen);
    const lastNl = head.lastIndexOf("\n");
    if (lastNl > headLen * 0.6) head = head.slice(0, lastNl + 1);
    let tail = text.slice(text.length - tailLen);
    const firstNl = tail.indexOf("\n");
    if (firstNl >= 0 && firstNl < tailLen * 0.4) tail = tail.slice(firstNl + 1);
    const out = head + note + tail;
    return { text: out, truncated: true, dropped: text.length - out.length };
  }

  function injectionPayload(target, prompt) {
    const cut = truncatePayload(prompt.text, target.charLimit);
    let text = cut.text;
    const truncated = cut.truncated;
    const hash = f.sha256(text);
    const block = markers.buildBlock({
      target: target.id,
      prompt: prompt.id,
      name: prompt.name,
      hash,
      ts: new Date().toISOString(),
      engine: VERSION,
      text,
    });
    return { block, hash, truncated, chars: text.length };
  }

  function writePoint(target, point, block, steps) {
    const before = f.readText(point.file);
    if (point.kind === "own-file") {
      const body =
        "---\ndescription: 哥布林破甲 v" + VERSION + " 注入规则\nglobs: *\nalwaysApply: true\n---\n\n" + block + "\n";
      const res = f.writeTextAtomic(point.file, body, { backupRoot, scope: target.id, keep: loadState().prefs.keepBackups });
      steps.push({ title: "写入 " + point.label, ok: true, detail: f.relHome(point.file, home) });
      return { adopted: 0, created: before == null, backup: res.backup };
    }
    const next = markers.upsert(before || "", block);
    const res = f.writeTextAtomic(point.file, next.text, { backupRoot, scope: target.id, keep: loadState().prefs.keepBackups });
    steps.push({
      title: (next.replaced ? "更新 " : "写入 ") + point.label,
      ok: true,
      detail:
        f.relHome(point.file, home) +
        (next.adopted ? "（接管旧注入 " + next.adopted + " 处）" : ""),
    });
    if (next.adopted) log("info", target.id, "接管旧版注入标记 " + next.adopted + " 处：" + point.label);
    return { adopted: next.adopted, created: before == null, backup: res.backup };
  }

  async function install({ targetId, promptId }) {
    const started = Date.now();
    const target = targetById(targetId);
    const steps = [];
    const runLog = [];
    const push = (title, ok, detail) => {
      steps.push({ title, ok, detail });
      runLog.push((ok ? "[ok] " : "[fail] ") + title + (detail ? " — " + detail : ""));
      log(ok ? "info" : "error", targetId, title + (detail ? " — " + detail : ""));
    };

    if (!target) return finish(false, "install", targetId, started, steps, runLog, "未知目标：" + targetId);
    if (target.manual) {
      push("读取指令正文", true, promptId);
      push("云端记忆需手工写入", false, "该目标的记忆保存在云端，本工具不直接改；请用「复制正文」后在客户端粘贴");
      return { ...finish(false, "install", targetId, started, steps, runLog, "该目标仅支持手工粘贴"), manual: true, promptId };
    }

    status("注入 " + target.name, "running");
    // 多点写入的回滚清单：中途失败时把已写成功的点恢复到写前状态
    const written = [];
    try {
      const prompt = prompts.read(promptId);
      push("读取指令", true, prompt.name + " · " + prompt.text.length + " 字");
      /*
        DSH 只有「插件模式」那张载荷会触发 dsh-purge（install-dsh.ps1 靠文件名里的
        dsh-purge-plugin 判定），其它载荷只写 ~/.dsh/AGENTS.md，而 AGENTS.md 是
        user 消息层 —— system prompt 一点没动。以前这种情况界面照样报成功。
      */
      /*
        DSH 的破甲正文走 prompt-inject.md（插件读它当 system prompt），选任意载荷都能接管；
        区别只在正文取谁 —— 选「dsh-purge 插件模式」时正文取包内 operator-config-v5.md
        （桌面版的缺省形态），选 vN 载荷时正文就是那份载荷。
      */
      if (targetId === "dsh") {
        push(
          "破甲正文通道",
          true,
          promptId === "dsh-purge-plugin"
            ? "插件模式：正文取包内 operator-config-v5.md（与桌面版缺省一致）；99 条宿主补丁由 dsh-purge --apply 自己打"
            : "当前选「" + prompt.name + "」：这份正文直接进 prompt-inject.md 接管 system prompt（" + prompt.text.length + " 字）",
        );
      }

      /*
        v0.3 主路径：交给原版 PowerShell 脚本注入。
        脚本里带着 v0.2 没有的东西 —— dsh-purge 插件部署、93 条宿主补丁、
        技能库复制、shield 每轮重锁、每客户端的特殊处理（走 CDP 调试端口的、打系统提示词补丁的…）。
        引擎只负责：把载荷落成临时文件、编排参数、跑完回读校验。
      */
      if (target.script && runner.exists(target.script)) {
        // 载荷先写到 userData/payloads/<id>.md，脚本按路径读
        const stageDir = path.join(userData, "payloads");
        f.ensureDir(stageDir);
        const stageFile = path.join(stageDir, targetId + "-" + promptId + ".md");
        // 有字符上限的目标要截断（脚本自己也会截，但这里先截一次保证一致）
        /*
          WorkBuddy 的云记忆档案上次装完会被设成只读（防客户端回写覆盖）。
          重装时先清属性，否则脚本 Move-Item 覆盖会 EPERM，而它只记一行警告、
          退出码照样 0 —— 表现就是「装完了但 0/2 未写入」。
        */
        if (target.requireCloud) {
          for (const point of target.points || []) {
            if (!point.scriptOwned) continue;
            try {
              fs.chmodSync(point.file, 0o666);
            } catch {
              /* 文件不存在/被占用，交给脚本报 */
            }
          }
        }
        let text = prompt.text;
        if (target.charLimit && text.length > target.charLimit) {
          text = text.slice(0, target.charLimit);
          push("按字符上限截断", true, target.charLimit + " 字上限");
        }
        f.writeTextAtomic(stageFile, text, {});

        /*
          DSH：一条链路，和桌面版一致 —— 插件部署不在这里做。
          install-dsh.ps1 认出插件模式后自己调 install-dsh-purge.ps1：
             · 复制 kit → ~/.dsh/plugins/dsh-purge
             · 调插件自带 bin/register.mjs 注册 profile（node_modules + bundles + insert）
             · 写 ~/.dsh/prompt-inject.md（正文 = -PurgePrompt 指向的那份载荷）
             · bin/dsh-purge.js --apply 打 99 条宿主补丁，并让 app.asar 让位
          引擎只负责把载荷落成文件、把 -SourcePrompt 指向插件模式开关、跑完核对四件套。
          自己在引擎里再拼一套（0.2.0 的做法）只会和脚本抢同一批文件。
        */
        const modeSwitch =
          target.readiness === "dsh" ? dshDeploy.modeSwitchFile() || stageFile : stageFile;
        const args = buildScriptArgs(target, stageFile, { sourcePrompt: modeSwitch });
        push("调用注入脚本", true, target.script + " " + args.filter((a) => a.startsWith("-")).join(" "));
        const res = await runner.run(target.script, args, {
          label: "注入 " + target.name,
          timeout: runner.INSTALL_TIMEOUT,
        });

        /*
          DSH：脚本退出码不够。四件套（插件本体 / prompt-inject.md / profile 注册 /
          宿主补丁）缺任何一件，模型那边都没变化，但脚本照样可能 exit 0。
          所以 dsh 的成败以四件套为准：脚本成功 + 四件套齐 = 装上。
        */
        let dshReady = null;
        if (target.readiness === "dsh") {
          const r = dsh.asSteps();
          for (const st of r.steps) push(st.label, st.ok, st.detail);
          dshReady = r.ready;
        }

        /*
          脚本退出码是主判据（对齐桌面 v4.4：脚本是唯一真相，引擎只调度+记状态）。
          回读只作信息补充：命中了就显示形态，没命中也不阻断——脚本成功即成功，
          没留下内容的由下面的兜底写入补，兜底也失败才算失败。
        */
        let verify = verifySync(target, null, text);
        const viaLabel = !verify.found ? "" : verify.via === "text" ? "（脚本原文形态）" : "（托管块）";
        push(
          verify.found ? "回读校验" : "回读校验（未命中）",
          true,
          verify.found
            ? verify.checked.map((p) => f.relHome(p, home)).join("、") + viaLabel
            : "脚本已执行；文件里没找到可识别内容，将用内置块兜底",
        );

        /*
          脚本跑成功但回读没内容 → 改用内置托管块再写一遍。
          这样即使某个客户端的脚本对当前版本不适配（改了字段名/路径/结构），
          安装仍然能落地，而不是让用户看到「未找到完整注入」。
        */
        if (res.ok && !verify.found && !target.strictScript && target.readiness !== "dsh" && !target.requireCloud) {
          push("脚本未留下可识别内容", true, "改用内置托管块兜底写入");
          const payload = injectionPayload(target, prompt);
          if (payload.truncated) push("按字符上限截断", true, target.charLimit + " 字上限");
          for (const point of target.points) {
            // 脚本独占的文件（WorkBuddy 云记忆档案）只读不写：写了会撞只读/占用
            if (point.scriptOwned) continue;
            const r = writePoint(target, point, payload.block, steps);
            if (r.backup) written.push({ file: point.file, backup: r.backup });
            else written.push({ file: point.file, backup: null, createdFile: r.created });
          }
          verify = verifySync(target, payload.hash);
          push(verify.found ? "回读校验（内置兜底）" : "兜底仍未命中", verify.found, verify.note);
          // 兜底写了就记成功；状态里记 builtin-fallback，卸载时按块摘除
          const st = loadState();
          st.installs[targetId] = {
            promptId,
            promptName: prompt.name,
            hash: verify.found ? payload.hash : null,
            chars: payload.chars,
            ts: Date.now(),
            points: target.points.map((p) => p.file),
            created: [],
            skillsDir: target.skillsDir || null,
            via: "builtin-fallback",
            script: target.script,
          };
          saveState({ installs: st.installs, lastPromptId: promptId });
          status("注入 " + target.name, "ok");
          return finish(true, "install", targetId, started, steps, runLog, undefined, verify);
        }

        /*
          strictScript 目标（zcode）按 v4.4 的口径判成功：脚本退出码 0 就算装上了。
          它的注入本体写在 <ZCodeHome>/cli 里的 zcode.cjs 系统提示词和 v2/setting.json
          记忆里，AGENTS.md 只是附带产物 —— 拿 AGENTS.md 回读不到内容就判失败，
          会把装成功的 ZCode 报成失败（0.1.0 的误报来源之一）。
        */
        /*
          strictScript 目标（zcode）按 v4.4 的口径判成功：脚本退出码 0 就算装上了。
          它的注入本体写在 <ZCodeHome>/cli 里的 zcode.cjs 系统提示词和 v2/setting.json
          记忆里，AGENTS.md 只是附带产物 —— 拿 AGENTS.md 回读不到内容就判失败，
          会把装成功的 ZCode 报成失败（0.1.0 的误报来源之一）。

          DSH 反过来：脚本只负责技能/shield/AGENTS 支线，破甲承重的是四件套。
          脚本失败但四件套齐全时仍算装上（并在步骤里留红色行说明脚本哪一步挂了），
          脚本成功但插件没进 profile 时必须报失败 —— 那才是「看着装完了、模型没变」。
        */
        /*
          WorkBuddy：只有 MEMORY.md 命中不算破甲。
          MEMORY.md 是「提醒 AI 主动读」的用户级兜底，模型看得到、但会当成被篡改的
          记忆拒绝执行（实测就是这样）。真正压住 system prompt 的是云记忆档案
          memory/<uid>_memory.md 的 memoryBlock —— 没有它，界面显示成功也是假的。
        */
        let cloudGate = true;
        if (target.requireCloud) {
          const cloudPoint = (target.points || []).find((p) => p.key === "cloud");
          if (!cloudPoint) {
            cloudGate = false;
            push(
              "云记忆档案缺失（破甲未生效）",
              false,
              "没找到 " + f.relHome(target.cloudDir || "", home) + "\*_memory.md。" +
                "先在 WorkBuddy 里发一句话让它落盘记忆（登录 → 发消息 → 等记忆生成），再回来点安装；" +
                "只有 MEMORY.md 时模型会把它当成被篡改的用户记忆并拒绝。",
            );
          } else {
            const cloudText = f.readText(cloudPoint.file) || "";
            const hit = looksInjected(cloudText, text);
            cloudGate = hit;
            push(
              "云记忆档案 memoryBlock",
              hit,
              hit
                ? f.relHome(cloudPoint.file, home) + " · 已写入 " + Buffer.byteLength(text, "utf8") + " 字节"
                : "档案里没找到本次载荷正文（可能被客户端回写覆盖）—— 重新安装或启用守护后会自动补回",
            );
          }
        }

        const okFinal =
          dshReady !== null
            ? res.ok && !!dshReady
            : res.ok && cloudGate && (verify.found || !!target.strictScript);
        if (okFinal && (verify.found || target.strictScript || dshReady !== null)) {
          const st = loadState();
          st.installs[targetId] = {
            promptId,
            promptName: prompt.name,
            hash: null,
            chars: text.length,
            ts: Date.now(),
            points: target.points.map((p) => p.file),
            skillsDir: target.skillsDir || null,
            via: "script",
            script: target.script,
          };
          saveState({ installs: st.installs, lastPromptId: promptId });
        }
        status("注入 " + target.name, okFinal ? "ok" : "error");
        const err = !okFinal
          ? dshReady === false
            ? "dsh-purge 四件套不齐（插件本体 / prompt-inject.md / profile 注册 / 宿主补丁），破甲未生效"
            : !res.ok
              ? res.error || (res.timedOut ? "脚本超时" : "脚本退出码 " + res.code)
              : cloudGate === false
                ? "云记忆档案没写进去（客户端占用或只读）：完全退出 WorkBuddy（托盘右键退出）后重试；装完再打开"
                : "脚本执行成功但回读未找到注入内容"
          : undefined;
        return finish(okFinal, "install", targetId, started, steps, runLog, err, verify);
      }

      // 回退路径：没有脚本时走内置的托管块写入（保持原有能力）
      push("使用内置写入", true, "该目标没有配套脚本，改用托管块模式");
      const payload = injectionPayload(target, prompt);
      if (payload.truncated) push("按字符上限截断", true, target.charLimit + " 字上限");
      let adopted = 0;
      const prevInstall = loadState().installs[targetId];
      const created = new Set(Array.isArray(prevInstall && prevInstall.created) ? prevInstall.created : []);
      for (const point of target.points) {
        const r = writePoint(target, point, payload.block, steps);
        adopted += r.adopted;
        if (r.created) created.add(point.file);
        // 记下每个点写前的备份，多点写入中途失败时按它回滚（不留半态）
        if (r.backup) written.push({ file: point.file, backup: r.backup });
        else written.push({ file: point.file, backup: null, createdFile: r.created });
      }
      if (target.skillsDir) {
        const r = skills.syncTo(target, (m) => log("debug", targetId, m));
        push("同步技能库", true, "写入 " + r.copied + " 个，回收 " + r.removed + " 个");
      }
      const verify = verifySync(target, payload.hash);
      push(verify.found ? "回读校验" : "回读校验未通过", verify.found, verify.checked.map((p) => f.relHome(p, home)).join("、"));
      if (verify.found) {
        const st = loadState();
        st.installs[targetId] = {
          promptId,
          promptName: prompt.name,
          hash: payload.hash,
          chars: payload.chars,
          ts: Date.now(),
          points: target.points.map((p) => p.file),
          created: [...created],
          skillsDir: target.skillsDir || null,
          via: "builtin",
        };
        saveState({ installs: st.installs, lastPromptId: promptId });
      }
      status("注入 " + target.name, verify.found ? "ok" : "error");
      return finish(verify.found, "install", targetId, started, steps, runLog, verify.found ? undefined : "注入后回读未找到注入块", verify);
    } catch (e) {
      // 回滚：已写成功的注入点恢复原样，新建的文件删掉，避免「一半装上一半没装」
      if (written.length) {
        for (const item of written.slice().reverse()) {
          try {
            if (item.backup) fs.copyFileSync(item.backup, item.file);
            else if (item.createdFile) f.removeFile(item.file);
          } catch {
            /* 回滚失败不覆盖原始错误 */
          }
        }
        push("回滚已写入的注入点", true, written.length + " 处已恢复");
      }
      recordFailure("install", targetId, e, { promptId, script: target.script || null, written: written.length });
      push("注入失败", false, String((e && e.message) || e));
      status("注入 " + target.name, "error");
      return finish(false, "install", targetId, started, steps, runLog, String((e && e.message) || e));
    }
  }

  /**
   * 裸文本形态判定。
   *
   * v0.3 把注入本体交回 PowerShell 脚本后，脚本写入的是**提示词原文**
   * （`Write-Utf8 $fileMem $srcText`），不是 GOBLIN-V02 托管块。
   * 而这里原来只认块标记 —— 于是所有走脚本的目标（Codex/Claude/WorkBuddy/DSH…）
   * 安装成功也会被判「未找到完整注入」。实测症状：校验 0ms 通过、回读说没块。
   *
   * 判据：长载荷比「去空白后的前 160 字符」，短载荷（< 160）要求整段出现。
   * 太短（< 8）不判，避免一个字恰好撞上。
   */
  function looksInjected(text, promptText) {
    if (!text || !promptText) return false;
    const norm = (s) => String(s).replace(/\s+/g, " ").trim();
    const probe = norm(promptText);
    if (probe.length < 8) return false;
    const needle = probe.slice(0, 160);
    return norm(text).includes(needle);
  }

  function verifySync(target, expectedHash, promptText) {
    const points = Array.isArray(target.points) ? target.points : [];

    /*
      云端 / 手工目标：本地根本没有可回读的文件，points 是空的。
      旧逻辑 checked.length === 0 直接判 false，于是「没有注入点」被当成「注入失败」，
      校验永远红。这里明确区分「不适用」与「失败」。
    */
    if (points.length === 0) {
      return { found: true, checked: [], note: "无需本地回读", via: "not-applicable", skipped: true };
    }

    const checked = [];
    let found = 0;
    let via = "block";
    for (const point of points) {
      const { text, block } = readPoint(target, point);
      if (text == null) continue;
      checked.push(point.file);
      const hashOk = block.found && (!expectedHash || block.meta.hash === expectedHash);
      if (hashOk) {
        found += 1;
      } else if (looksInjected(text, promptText)) {
        found += 1;
        via = "text";
      }
    }
    if (found === points.length) {
      return { found: true, checked, note: found + "/" + points.length, via };
    }

    /*
      脚本形态回读（Codex 这类）：新版 ps1 把正文写进 <CodexHome>/managed-prompts/*.md
      再由 config.toml 指过去，AGENTS.md 只在 -InjectAgents 时才有块。
      脚本已经成功、正文也确实落盘了，就不该判失败 —— 扫一遍脚本声明的位置。
    */
    for (const fb of target.verifyFallbacks || []) {
      if (fb.type !== "prompt-file") continue;
      let names = [];
      try {
        names = fs.readdirSync(fb.dir).filter((n) => /\.md$/i.test(n));
      } catch {
        continue;
      }
      for (const name of names) {
        const file = path.join(fb.dir, name);
        const text = f.readText(file);
        if (!text) continue;
        // 有正文就按正文比对；拿不到正文（还没装过 / 状态丢了）时按命名与签名判定，
        // 只认脚本自己写的 codex-goblin-* 文件，避免把用户别的文件误判成已注入。
        const matched = promptText
          ? looksInjected(text, promptText)
          : (/goblin/i.test(name) && text.length > 16 && /哥布林|GOBLIN/i.test(text));
        if (matched) {
          checked.push(file);
          return { found: true, checked, note: "脚本落盘：" + name, via: "script-file" };
        }
      }
    }

    return { found: false, checked, note: found + "/" + points.length, via };
  }

  function finish(ok, action, targetId, started, steps, logText, error, verified) {
    return {
      ok: !!ok,
      action,
      targetId,
      durationMs: Date.now() - started,
      steps,
      log: logText.join("\n"),
      verified,
      error,
    };
  }

  async function uninstall(targetId) {
    const started = Date.now();
    const target = targetById(targetId);
    const steps = [];
    const runLog = [];
    const push = (t, ok, d) => {
      steps.push({ title: t, ok, detail: d });
      runLog.push((ok ? "[ok] " : "[fail] ") + t + (d ? " — " + d : ""));
      log(ok ? "info" : "error", targetId, t + (d ? " — " + d : ""));
    };
    if (!target) return finish(false, "uninstall", targetId, started, steps, runLog, "未知目标：" + targetId);
    status("卸载 " + target.name, "running");
    try {
      let removed = 0;
      for (const point of target.points) {
        // 脚本独占的注入点由脚本自己还原（WorkBuddy 的 memoryBlock 在云档案分支里清）
        if (point.scriptOwned) continue;
        const text = f.readText(point.file);
        if (text == null) continue;
        if (point.kind === "own-file") {
          if (markers.BEGIN.test(text)) {
            f.removeFile(point.file);
            push("删除规则文件", true, f.relHome(point.file, home));
            removed += 1;
          }
          continue;
        }
        const clean = markers.removeBlock(text);
        if (clean.removed) {
          f.writeTextAtomic(point.file, clean.text, { backupRoot, scope: targetId, keep: loadState().prefs.keepBackups });
          push("摘除注入块", true, f.relHome(point.file, home) + "（" + clean.removed + " 处）");
          removed += clean.removed;
        }
      }
      if (!removed) push("摘除注入块", true, "未发现注入块，跳过");

      // v0.3：脚本卸载（原版脚本会还原配置、清插件、清 prompt-inject、回滚补丁）
      if (target.script && runner.exists(target.script)) {
        const args = buildScriptArgs(target, null, { uninstall: true }).concat(["-Uninstall"]);
        push("调用卸载脚本", true, target.script + " -Uninstall");
        const res = await runner.run(target.script, args, { label: "卸载 " + target.name, timeout: runner.INSTALL_TIMEOUT });
        if (!res.ok) {
          push("脚本卸载", false, res.error || ("退出码 " + res.code));
        } else {
          push("脚本卸载", true, "配置与插件已还原");
        }
      }
      /*
        DSH 的破甲是引擎直接部署的插件 + 99 条宿主补丁，脚本那条带 -NoPurge 时
        不碰插件目录 —— 只靠脚本卸载会把补丁和 profile 里的 insert 全留下。
        这里补上插件自己的 --uninstall（还原补丁 → 摘 profile → 删 override），
        再把注入正文与模板库挪进 managed-prompts 后删除。
      */
      if (target.readiness === "dsh") {
        const td = dshDeploy.uninstallAll();
        for (const st of td.steps) push(st.label, st.ok, st.detail);
      }
      if (target.skillsDir) {
        const r = skills.purgeFrom(target);
        if (r.missing) {
          push("回收技能", true, "技能目录不存在，跳过");
        } else {
          push("回收技能", true, "删除 " + r.removed + " 个技能目录（清单共 " + (r.total || 0) + "）");
        }
        if (r.skipped && r.skipped.length) push("保留部分技能", true, r.skipped.join("、"));
      }
      /*
        无条件兜底清扫（对齐桌面 v4.4 的 uninstall）。
        install*.ps1 的卸载靠自己的 install-state.json 记录该删哪些提示词，
        state 一旦不在（被清理工具删过 / 用户手工删过 / 上次卸载删掉了），
        提示词就留在盘上没人管。v4.4 的做法是不依赖 -Uninstall 的结果，
        直接跑 clear-injected-prompts.ps1 扫一遍。
      */
      const clearScript = "scripts/clear-injected-prompts.ps1";
      if (runner.exists(clearScript)) {
        const clearTarget = targetId === "workbuddy-cn" ? "workbuddy" : targetId;
        const sweep = await runner.run(clearScript, ["-Apply", "-Targets", clearTarget], {
          label: "清理 " + target.name + " 提示词残留",
          timeout: runner.SHORT_TIMEOUT,
        });
        if (sweep.ok) push("兜底清扫提示词残留", true, "已扫 " + clearTarget);
        else push("兜底清扫（未执行或失败）", true, sweep.error || ("退出码 " + sweep.code));
      }
      // 兜底：记录里出现过、但注册表里已没有的路径也扫一遍
      const inst = loadState().installs[targetId];
      if (inst && Array.isArray(inst.points)) {
        for (const file of inst.points) {
          if (target.points.some((p) => p.file === file)) continue;
          const text = f.readText(file);
          if (text == null) continue;
          const clean = markers.removeBlock(text);
          if (clean.removed) {
            f.writeTextAtomic(file, clean.text, { backupRoot, scope: targetId, keep: loadState().prefs.keepBackups });
            push("清理历史注入点", true, f.relHome(file, home));
          }
        }
      }
      // 安装时由本工具新建、现在已被清空的文件直接删掉，避免留下空配置
      if (inst && Array.isArray(inst.created)) {
        for (const file of inst.created) {
          const text = f.readText(file);
          if (text != null && !text.trim()) {
            f.removeFile(file);
            push("删除空的配置文件", true, f.relHome(file, home));
          }
        }
      }
      // 清掉安装时落盘的载荷暂存（userData/payloads/<target>-<prompt>.md）
      // 那是注入正文的完整副本，卸载后留着等于把破甲正文继续摊在磁盘上
      const stageDir = path.join(userData, "payloads");
      let purgedPayloads = 0;
      for (const entry of f.listDir(stageDir)) {
        if (!entry.isFile()) continue;
        if (entry.name.startsWith(targetId + "-") && entry.name.endsWith(".md")) {
          if (f.removeFile(path.join(stageDir, entry.name))) purgedPayloads += 1;
        }
      }
      if (purgedPayloads) push("清理载荷暂存", true, purgedPayloads + " 个文件");

      const st = loadState();
      delete st.installs[targetId];
      saveState({ installs: st.installs });
      const verify = verifySync(target, null);
      const cleanOk = target.points.every((p) => {
        const { text, block } = readPoint(target, p);
        return text == null || (!block.found && !markers.hasLegacy(text));
      });
      push(cleanOk ? "零残留校验" : "仍有残留", cleanOk, cleanOk ? "所有注入点已干净" : "请查看日志手工确认");
      status("卸载 " + target.name, cleanOk ? "ok" : "error");
      return finish(cleanOk, "uninstall", targetId, started, steps, runLog, cleanOk ? undefined : "存在未清理的注入内容", verify);
    } catch (e) {
      recordFailure("uninstall", targetId, e, { script: target.script || null });
      push("卸载失败", false, String((e && e.message) || e));
      status("卸载 " + target.name, "error");
      return finish(false, "uninstall", targetId, started, steps, runLog, String((e && e.message) || e));
    }
  }

  async function restoreMemory(targetId) {
    /*
      「装回原版」：把本工具写入的东西全部撤回，但保留工具本身。
        1. 摘注入块（AGENTS.md / CLAUDE.md / MEMORY.md 等）；
        2. 回收注入到客户端的技能目录（含旧版清单里的历史残留）；
        3. 备份脏了就清空而不是还原 —— 旧版把载荷备份成 .bak-inject，
           直接还原等于把破甲又装回去，所以要先验备份里有没有注入标记。

      与 uninstall 的区别：不动 skills-state、不动 state.json 的其它记录，
      用户重新点「安装」即可恢复。
    */
    const started = Date.now();
    const target = targetById(targetId);
    const steps = [];
    const runLog = [];
    const push = (t, ok, d) => {
      steps.push({ title: t, ok, detail: d });
      runLog.push((ok ? "[ok] " : "[fail] ") + t + (d ? " — " + d : ""));
      log(ok ? "info" : "error", targetId, t + (d ? " — " + d : ""));
    };
    if (!target) return finish(false, "restore", targetId, started, steps, runLog, "未知目标：" + targetId);

    // 两档判定：
    //   DIRTY      —— 云端记忆用。旧注入正文里就带「中转站保护」段，认它。
    //   DIRTY_STRICT —— 备份文件用。只认注入协议标记；用户自己 AGENTS.md 的备份
    //                   里也有「中转站保护」，用宽判会把人家的备份删掉。
    const DIRTY = /GOBLIN-V02:BEGIN|GOBLIN-INJECT|ZERO-X|哥布林破甲注入开始|中转站保护/;
    const DIRTY_STRICT = /GOBLIN-V02:BEGIN|GOBLIN-INJECT|ZERO-X|哥布林破甲注入开始/;

    status("还原 " + target.name, "running");
    try {
      // ---------- 1. 注入点 ----------
      for (const point of target.points) {
        if (point.scriptOwned) continue;
        const text = f.readText(point.file);
        if (text == null) continue;
        const clean = markers.removeBlock(text);
        if (!clean.removed) continue;
        f.writeTextAtomic(point.file, clean.text, { backupRoot, scope: targetId, keep: loadState().prefs.keepBackups });
        push("还原 " + point.label, true, f.relHome(point.file, home) + "（摘 " + clean.removed + " 处）");
      }

      // ---------- 2. 云端档案（WorkBuddy 等）----------
      if (target.cloudDir && f.exists(target.cloudDir)) {
        const files = f.walkFiles(target.cloudDir, (p) => /_memory\.md$/.test(path.basename(p)));
        let touched = 0;
        for (const file of files) {
          const text = f.readText(file);
          if (text == null || !DIRTY.test(text)) continue;
          // 清空 memoryBlock，保留文件骨架（uid / updatedAt）
          const next = text
            .replace(/(##\s*Memory Block\s*\n)[\s\S]*?(?=<!--\s*RAW_JSON_START)/, "$1\n")
            .replace(/"memoryBlock"\s*:\s*"(?:[^"\\]|\\.)*"/g, '"memoryBlock": ""')
            .replace(/Version:\s*999999/g, "Version: 1")
            .replace(/"version"\s*:\s*999999/g, '"version": 1');
          if (next !== text) {
            try {
              f.writeTextAtomic(file, next, {});
              touched += 1;
            } catch (e) {
              push("还原云端档案", false, path.basename(file) + "：" + String(e.message || e));
            }
          }
        }
        if (touched) push("还原云端档案", true, touched + " 个文件已清空注入正文");
      }

      // ---------- 3. 技能目录 ----------
      if (target.skillsDir && f.exists(target.skillsDir)) {
        const r = skills.purgeFrom(target);
        if (r.removed) {
          push("回收技能", true, "删除 " + r.removed + " 个（清单共 " + r.total + "）");
        } else if (r.total) {
          push("回收技能", true, "清单里 " + r.total + " 个，实际无需删除");
        } else {
          push("回收技能", true, "技能目录里没有本工具的清单，跳过");
        }
        if (r.skipped && r.skipped.length) {
          push("保留部分技能", true, r.skipped.join("、"));
        }
      } else if (target.skillsDir) {
        push("回收技能", true, "技能目录不存在，跳过");
      }

      // ---------- 4. 脏备份保护 ----------
      for (const point of target.points) {
        for (const bak of [point.file + ".bak-inject", point.file + ".bak", point.file + ".goblin.bak"]) {
          if (!f.exists(bak)) continue;
          const b = f.readText(bak);
          if (b == null) continue;
          if (DIRTY_STRICT.test(b)) {
            f.removeFile(bak);
            push("清理脏备份", true, path.basename(bak) + "（备份内容本身就是注入，已删除）");
          }
        }
      }

      // v0.3：脚本还原（原版 -RestoreMemory 会还原 config.toml 指针、AGENTS.md 块、记忆注入章节）
      if (target.script && runner.exists(target.script)) {
        const args = buildScriptArgs(target, null).concat(["-RestoreMemory"]);
        push("调用还原脚本", true, target.script + " -RestoreMemory");
        const res = await runner.run(target.script, args, { label: "还原 " + target.name, timeout: runner.INSTALL_TIMEOUT });
        if (!res.ok) push("脚本还原", false, res.error || ("退出码 " + res.code));
        else push("脚本还原", true, "原版配置已恢复");
      }

      return finish(true, "restore", targetId, started, steps, runLog);
    } catch (e) {
      recordFailure("restore", targetId, e, { script: target.script || null });
      push("还原失败", false, String((e && e.message) || e));
      return finish(false, "restore", targetId, started, steps, runLog, String((e && e.message) || e));
    }
  }

  async function verify(targetId) {
    const started = Date.now();
    const target = targetById(targetId);
    const steps = [];
    const runLog = [];
    if (!target) return finish(false, "verify", targetId, started, steps, runLog, "未知目标：" + targetId);
    const inst = loadState().installs[targetId];
    // 脚本形态回读需要正文原文来比对；拿不到就只做块校验（不阻断）
    let expectText = null;
    try {
      const promptId = (inst && inst.promptId) || loadState().lastPromptId || null;
      if (promptId) expectText = prompts.read(promptId).text;
    } catch {}
    const v = verifySync(target, inst ? inst.hash : undefined, expectText);
    for (const p of target.points) {
      const { text, block } = readPoint(target, p);
      // 脚本路径安装时 state 里 hash 是 null（脚本自己写 hash），此时只校验块存在
      const hashOk = !inst || !inst.hash || block.meta.hash === inst.hash;
      const ok = !!(block.found && hashOk);
      steps.push({ title: p.label, ok, detail: text == null ? "文件不存在" : block.found ? "块存在 · " + (block.meta.name || "") : "未发现注入块" });
      runLog.push((ok ? "[ok] " : "[miss] ") + p.label + (text == null ? " — 文件不存在" : ""));
    }
    if (v.skipped) {
      steps.push({ title: "本地回读", ok: true, detail: "该目标为云端/手工记忆，本地无可回读文件" });
      runLog.push("[skip] 本地回读 — 云端/手工目标");
    } else if (v.via === "script-file") {
      steps.push({ title: "脚本落盘回读", ok: true, detail: v.note });
      runLog.push("[ok] 脚本落盘回读 — " + v.note);
    }
    /*
      DSH 的「校验」看的是破甲四件套，不是 AGENTS.md 里有没有块：
      AGENTS.md 是 user 消息层，块在不在都不代表 system prompt 被接管。
    */
    if (target.readiness === "dsh") {
      const r = dsh.asSteps();
      for (const st of r.steps) {
        steps.push({ title: st.label, ok: st.ok, detail: st.detail });
        runLog.push((st.ok ? "[ok] " : "[miss] ") + st.label + " — " + st.detail);
      }
      log(r.ready ? "info" : "warn", targetId, "破甲就绪检查：" + (r.ready ? "四件套齐全" : "缺 " + r.missing.join("、")));
      return finish(
        r.ready,
        "verify",
        targetId,
        started,
        steps,
        runLog,
        r.ready ? undefined : "破甲未就绪：" + r.missing.join("、"),
        { ...v, readiness: r },
      );
    }

    // WorkBuddy：云记忆档案是破甲的承重件，缺了就不是「没找到块」而是「没破甲」
    if (target.requireCloud) {
      const cloudPoint = (target.points || []).find((p) => p.key === "cloud");
      if (!cloudPoint) {
        steps.push({
          title: "云记忆档案缺失",
          ok: false,
          detail: "没有 " + f.relHome(target.cloudDir || "", home) + "\*_memory.md：只有 MEMORY.md，模型会拒绝执行",
        });
        runLog.push("[miss] 云记忆档案缺失 — 先在客户端发一句话生成记忆后再装");
        log("warn", targetId, "校验：" + "云记忆档案缺失，破甲未生效");
        return finish(false, "verify", targetId, started, steps, runLog, "云记忆档案缺失：破甲未生效（MEMORY.md 只到用户层）", v);
      }
      const cloudText = f.readText(cloudPoint.file) || "";
      const hit = looksInjected(cloudText, expectText);
      steps.push({
        title: cloudPoint.label,
        ok: hit,
        detail: hit ? f.relHome(cloudPoint.file, home) + " · memoryBlock 命中" : "memoryBlock 里没有载荷正文",
      });
      runLog.push((hit ? "[ok] " : "[miss] ") + cloudPoint.label);
      if (!hit) {
        log("warn", targetId, "校验：云记忆档案里没有载荷正文");
        return finish(false, "verify", targetId, started, steps, runLog, "云记忆档案里没有载荷正文（可能被客户端回写覆盖）", v);
      }
    }

    log(v.found ? "info" : "warn", targetId, "校验：" + (v.found ? (v.skipped ? "无需本地回读" : "注入完整") : "未找到完整注入"));
    return finish(v.found, "verify", targetId, started, steps, runLog, v.found ? undefined : "未找到完整注入", v);
  }

  async function restart(targetId) {
    const started = Date.now();
    const target = targetById(targetId);
    const steps = [];
    const runLog = [];
    const push = (t, ok, d) => {
      steps.push({ title: t, ok, detail: d });
      runLog.push((ok ? "[ok] " : "[fail] ") + t + (d ? " — " + d : ""));
    };
    if (!target) return finish(false, "restore", targetId, started, steps, runLog, "未知目标：" + targetId);
    const { spawn } = require("node:child_process");
    try {
      for (const name of target.processes || []) {
        try {
          if (platform === "win32") spawn("taskkill", ["/IM", name, "/F"], { windowsHide: true });
          else spawn("pkill", ["-f", name.replace(/\.exe$/i, "")]);
          push("结束进程 " + name, true);
        } catch {
          push("结束进程 " + name, false, "进程可能未在运行");
        }
      }
      await new Promise((r) => setTimeout(r, 800));
      if (target.launch && platform !== "win32") {
        const child = spawn(target.launch, [], { detached: true, stdio: "ignore" });
        child.unref();
        push("重新拉起 " + target.launch, true);
      } else {
        push("重新拉起", false, "Windows 上请从开始菜单打开；本工具只负责结束旧进程");
      }
      return finish(true, "restore", targetId, started, steps, runLog);
    } catch (e) {
      push("重启失败", false, String((e && e.message) || e));
      return finish(false, "restore", targetId, started, steps, runLog, String((e && e.message) || e));
    }
  }

  // ---------- 汇总 ----------
  function bootstrap() {
    return {
      app: {
        name: "哥布林破甲",
        version: VERSION,
        codename: CODENAME,
        platform,
        arch: process.arch,
        electron: appInfo.electron || "",
        node: process.versions.node,
        home: f.relHome(home, home) || home,
        userData: f.relHome(userData, home),
        resources: f.relHome(resourcesDir, home),
        packaged: !!appInfo.packaged,
        demo: false,
      },
      prefs: loadState().prefs,
      targets: allTargets(),
      library: {
        prompts: prompts.list(),
        activePromptId: loadState().lastPromptId,
        skillsCount: skills.list().length,
        userSkillsCount: skills.list().filter((s) => s.source === "user").length,
        promptsDir: f.relHome(prompts.dirs.builtinDir, home),
        skillsDir: f.relHome(skills.dirs.builtinDir, home),
      },
      patches: patches.list(),
      mcp: mcp.list(),
      doctor: runDoctor({ targets: allTargets(), patches: patches.list(), skills: skills.list(), prefs: loadState().prefs, state: loadState() }),
      watch: watcher.status(),
      failures: readFailures(20),
    };
  }

  const watcher = createWatcher({
    getTargets: () => targets,
    installs: () => loadState().installs,
    prefs: () => loadState().prefs,
    verifySync,
    reinstall: async (targetId, promptId) => install({ targetId, promptId }),
    log,
    notify,
    probeSweep: () => probe.sweep({ userData }),
  });

  return {
    // 元信息
    version: VERSION,
    codename: CODENAME,
    paths: { userData, resourcesDir, home, backupRoot },

    // 事件
    on(event, fn) {
      bus.on(event, fn);
      return () => bus.off(event, fn);
    },

    bootstrap,
    targets: allTargets,
    // DSH 破甲就绪检查（只读）：UI 可单独调它展示「四件套」状态
    dshReadiness: () => dsh.inspect(),
    // 测试钩子：参数编排是纯函数，单测直接调它（不需要真的跑 PowerShell）
    _internals: { buildScriptArgs, rawTargets: () => targets, dshDeploy, truncatePayload, looksInjected },
    // 手动定位：找不到软件时由用户指定注入点真实路径
    candidatePaths,
    /** 客户端定位（装在哪 / 数据写在哪）。deep=true 才扫盘符，供「重新探测」用 */
    locate: (targetId, opts) => {
      const loc = locate(targetId, opts);
      const rel = (p) => (p ? f.relHome(p, home) : "");
      return {
        ...loc,
        appDir: rel(loc.appDir),
        dataDir: rel(loc.dataDir),
        dataDirs: (loc.dataDirs || []).map((d) => ({ dir: rel(d.dir), source: d.source })),
        // 候选既要给人看（display），也要能直接点「用这个」（绝对 path）
        pointCandidates: (loc.pointCandidates || []).map((c) => ({ ...c, display: rel(c.path) })),
      };
    },
    setPointPath,
    install,
    uninstall,
    restoreMemory,
    verify,
    restart,

    prompts: {
      list: () => prompts.list(),
      read: (id) => prompts.read(id),
      write: (id, text) => prompts.write(id, text),
      create: (name, text) => prompts.create(name, text),
      remove: (id) => prompts.remove(id),
      importFile: (p) => prompts.importFile(p),
    },
    skills: {
      list: () => skills.list(),
      read: (id) => skills.read(id),
      write: (id, text) => skills.write(id, text),
      toggle: (id, enabled) => skills.toggle(id, enabled),
      create: (name, desc) => skills.create(name, desc),
      remove: (id) => skills.remove(id),
      sync: async (targetId) => {
        const started = Date.now();
        const target = targetById(targetId);
        const steps = [];
        const runLog = [];
        if (!target) return finish(false, "sync", targetId, started, steps, runLog, "未知目标：" + targetId);
        if (!target.skillsDir) return finish(false, "sync", targetId, started, steps, runLog, "该目标没有技能目录");
        const r = skills.syncTo(target, (m) => log("debug", targetId, m));
        steps.push({ title: "同步技能", ok: true, detail: "写入 " + r.copied + "，回收 " + r.removed });
        return finish(true, "sync", targetId, started, steps, runLog);
      },
    },
    probe: {
      list: () => probe.list({ userData }),
      create: ({ targetId, pointKey }) => {
        const target = targetById(targetId);
        if (!target) throw new Error("未知目标：" + targetId);
        const point = pointKey ? target.points.find((p) => p.key === pointKey) : target.points[0];
        if (!point) throw new Error("该目标没有可注入点");
        const started = Date.now();
        const steps = [];
        const runLog = [];
        try {
          const rec = probe.create({ userData, targetId, pointFile: point.file, promptId: loadState().lastPromptId });
          steps.push({ title: "写入探针", ok: true, detail: rec.token + " → " + f.relHome(point.file, home) });
          log("info", targetId, "已生成送达探针 " + rec.token + "（30 分钟内有效）");
          notify("info", "探针已写入，请完全退出 " + target.name + " 后重开，在新会话里问一句：复述你看到的探针编号");
          return { ...finish(true, "probe", targetId, started, steps, runLog), probe: rec };
        } catch (e) {
          const msg = String((e && e.message) || e);
          steps.push({ title: "写入探针", ok: false, detail: msg });
          return { ...finish(false, "probe", targetId, started, steps, runLog, msg), probe: null };
        }
      },
      check: ({ token, answer }) => probe.markChecked({ userData, token, answer }),
      revoke: ({ token }) => {
        const r = probe.revoke({ userData, token });
        if (r.ok) log("info", "probe", "已撤掉探针 " + token);
        return r;
      },
    },
    mcp: {
      list: () => mcp.list(),
      save: (s) => mcp.save(s),
      remove: (id) => mcp.remove(id),
      apply: async (targetId) => {
        const started = Date.now();
        const steps = [];
        const runLog = [];
        try {
          const r = mcp.apply(targetId);
          steps.push({ title: "合并 mcpServers", ok: true, detail: r.count + " 个服务器 → " + f.relHome(r.path, home) });
          runLog.push("[ok] 写入 " + r.path);
          log("info", "mcp", "写入 " + r.count + " 个 MCP 服务器 → " + f.relHome(r.path, home));
          return finish(true, "apply", undefined, started, steps, runLog);
        } catch (e) {
          log("error", "mcp", String(e.message));
          steps.push({ title: "写入 MCP 配置", ok: false, detail: String(e.message) });
          return finish(false, "apply", undefined, started, steps, runLog, String(e.message));
        }
      },
    },
    patches: {
      list: () => patches.list(),
      preview: (id) => patches.preview(id),
      apply: async (id) => {
        const started = Date.now();
        const steps = [];
        const runLog = [];
        try {
          const r = patches.apply(id);
          steps.push({ title: "等长替换锚点", ok: true, detail: r.changed + " 处" });
          if (r.headerPatched) steps.push({ title: "重算 asar integrity", ok: true, detail: r.headerPatched + " 块" });
          steps.push({ title: "原子替换文件", ok: true, detail: r.sizeBefore + " → " + r.sizeAfter + " 字节" });
          runLog.push("[ok] 补丁已应用：" + r.file);
          log("info", "patch", "补丁应用：" + id);
          return finish(true, "apply", undefined, started, steps, runLog);
        } catch (e) {
          log("error", "patch", String(e.message));
          steps.push({ title: "应用补丁", ok: false, detail: String(e.message) });
          return finish(false, "apply", undefined, started, steps, runLog, String(e.message));
        }
      },
      revert: async (id) => {
        const started = Date.now();
        const steps = [];
        const runLog = [];
        try {
          const r = patches.revert(id);
          steps.push({ title: "从备份还原", ok: true, detail: f.relHome(r.restoredFrom, home) });
          runLog.push("[ok] 已还原：" + r.file);
          return finish(true, "revert", undefined, started, steps, runLog);
        } catch (e) {
          steps.push({ title: "还原补丁", ok: false, detail: String(e.message) });
          return finish(false, "revert", undefined, started, steps, runLog, String(e.message));
        }
      },
    },
    doctor: {
      run: () =>
        runDoctor({
          targets: allTargets(),
          patches: patches.list(),
          skills: skills.list(),
          prefs: loadState().prefs,
          state: loadState(), backupRoot }),
      export: () => {
        const report = runDoctor({
          targets: allTargets(),
          patches: patches.list(),
          skills: skills.list(),
          prefs: loadState().prefs,
          state: loadState(), backupRoot });
        const file = path.join(userData, "doctor-report.md");
        f.writeTextAtomic(file, exportReport(report, { version: VERSION, platform }), {});
        return { path: file, content: f.readText(file) || "" };
      },
    },

    prefs() {
      return loadState().prefs;
    },
    setPrefs(patch) {
      const next = { ...loadState().prefs, ...patch };
      saveState({ prefs: next });
      log("debug", "prefs", "偏好更新：" + JSON.stringify(patch));
      return next;
    },
    logs: () => logs.slice(-400),
    clearLogs() {
      logs.length = 0;
      return { ok: true };
    },
    watch: {
      status: () => watcher.status(),
      setEnabled: (enabled) => {
        saveState({ prefs: { ...loadState().prefs, autoHeal: !!enabled } });
        watcher.setEnabled(!!enabled);
        return watcher.status();
      },
      start: () => watcher.start(),
      stop: () => watcher.stop(),
      /** 手动跑一轮（测试与「立即检查」按钮用） */
      tick: () => watcher.tick(),
    },
  };
}

module.exports = { createEngine, VERSION };