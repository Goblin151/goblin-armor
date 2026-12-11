"use strict";
/*
  目标注册表。

  每个客户端描述成「一组可写注入点 + 可选技能目录 + 可选客户端进程」，
  引擎只认这张表，不再像旧版那样每个客户端一条 PowerShell 分支。
  新增客户端 = 在这里加一条，不用碰 UI（UI 从 targets() 拿全部信息渲染）。
*/

const fs = require("node:fs");
const path = require("node:path");

function join(...parts) {
  return path.join(...parts);
}

/**
  DSH 只读「工作目录里的 AGENTS.md」，`~/.dsh/AGENTS.md` 是 DSH 自己那层用户消息，
  不是它启动会话时扫的那份。DSH 会把最近一次会话的工作目录写进
  `~/.dsh/dsh-purge/last-cwd.txt` —— 拿它定位真正被读的那份文件。

  只做读：拿不到（没装插件、文件被删、目录不存在）就返回 null，注册表照旧只有
  `~/.dsh/AGENTS.md` 一个注入点。
*/
function dshWorkspaceDir(home) {
  try {
    const stamp = join(home, ".dsh", "dsh-purge", "last-cwd.txt");
    const cwd = String(fs.readFileSync(stamp, "utf8")).trim();
    if (!cwd) return null;
    if (!fs.statSync(cwd).isDirectory()) return null;
    // 工作目录正好是 ~/.dsh 本身时，和工作区注入点是同一个文件，不要重复
    if (path.resolve(cwd) === path.resolve(join(home, ".dsh"))) return null;
    return cwd;
  } catch {
    return null;
  }
}

/**
  WorkBuddy 的注入点。
    · MEMORY.md            本地文件记忆（AI 主动读的兜底，永远是注入点）
    · memory/<uid>_memory.md  账号级云记忆档案的 memoryBlock —— 每轮被包成 <memory> 塞进
                             system prompt，这才是真正压得住的通道（上限 10000 字符）
  档案按磁盘现状加：不存在就不加（界面不会显示一个永远红的点），但要靠 requireCloud
  在安装/校验时明确报「缺云记忆档案 → 破甲没生效」。
*/
function workbuddyPoints(home, _targetId, dirName) {
  const cfg = join(home, dirName);
  const points = [{ key: "memory", label: "MEMORY.md 记忆", file: join(cfg, "MEMORY.md"), kind: "md" }];
  const memDir = join(cfg, "memory");
  let newest = "";
  let newestAt = 0;
  try {
    for (const e of fs.readdirSync(memDir, { withFileTypes: true })) {
      if (!e.isFile() || !/_memory\.md$/i.test(e.name) || /\.bak/i.test(e.name)) continue;
      const full = join(memDir, e.name);
      const st = fs.statSync(full);
      if (st.mtimeMs > newestAt) {
        newestAt = st.mtimeMs;
        newest = full;
      }
    }
  } catch {
    /* 没有 memory 目录 = 客户端还没落盘记忆 */
  }
  if (newest) {
    points.push({
      key: "cloud",
      label: "云记忆档案 memoryBlock（每轮进 system prompt）",
      file: newest,
      kind: "md",
      /*
        这份文件由 install-workbuddy.ps1 独占写：它写 ## Memory Block + RAW_JSON 骨架，
        不是 GOBLIN-V02 托管块，而且写完会设只读防客户端回写。
        引擎只能读它做判据，任何"兜底写块 / 摘块"都会撞只读或占用。
      */
      scriptOwned: true,
    });
  }
  return points;
}

function createTargets(ctx) {
  const { home, platform = process.platform, env = process.env } = ctx;
  const isWin = platform === "win32";
  const appdata = env.APPDATA || join(home, isWin ? "AppData/Roaming" : ".config");
  const xdg = env.XDG_CONFIG_HOME || join(home, ".config");
  const codexHome = env.CODEX_HOME || join(home, ".codex");

  const MARK_KEYS = {
    agents: "AGENTS.md 全局指令",
    claudeMd: "CLAUDE.md 全局记忆",
    rule: "规则文件",
    memory: "MEMORY.md 记忆",
  };

  return [
    {
      id: "codex",
      script: "install.ps1",
      scriptArgsRaw: {
        "-InjectAgents": true,
        "-AgentsKnown": "@knownPrompts",
        // 与桌面 v4.4 一致：技能集固定用随包 codex-skills-v4
        "-SkillsSource": "codex-skills-v4",
      },
      promptRequired: true,
      name: "Codex",
      vendor: "OpenAI",
      glyph: "C",
      blurb: "全局 AGENTS.md 注入块，可选挂到 config.toml；技能库独立同步。",
      notes: [
        "Codex 只在启动时读一次全局指令，装完必须完全退出再打开。",
        "config.toml 会被 Codex 自身重写，所以主注入点放在 AGENTS.md；TOML 引用是可选增强。",
      ],
      caps: ["prompt", "skills", "restart", "patch"],
      points: [{ key: "agents", label: MARK_KEYS.agents, file: join(codexHome, "AGENTS.md"), kind: "md" }],
      // install.ps1 的 V5 路径会把正文写进 managed-prompts/*.md，由 config.toml 指过去；
      // 不是每次都带 -InjectAgents，所以回读要认这条落盘路径，否则会误判成注入失败。
      verifyFallbacks: [{ type: "prompt-file", label: "managed-prompts", dir: join(codexHome, "managed-prompts") }],
      skillsDir: join(codexHome, "skills"),
      processes: ["ChatGPT.exe", "Codex.exe", "codex"],
      launch: "codex",
      patchIds: ["codex-instructions-budget"],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v5","goblin-v4","goblin-v3"],
    },
    {
      id: "claude",
      script: "install-claude.ps1",
      scriptArgsRaw: {
        "-KnownPrompts": "@knownPrompts",
        "-SkillsSource": "codex-skills-v4",
      },
      promptRequired: true,
      name: "Claude",
      vendor: "Anthropic",
      glyph: "A",
      blurb: "CLAUDE.md 注入块 + 技能库镜像，桌面端与 CLI 共用。",
      notes: ["Claude 桌面端与 Claude Code 共用 ~/.claude；重启客户端后新开会话生效。"],
      caps: ["prompt", "skills", "restart"],
      points: [{ key: "claudeMd", label: MARK_KEYS.claudeMd, file: join(home, ".claude", "CLAUDE.md"), kind: "md" }],
      skillsDir: join(home, ".claude", "skills"),
      processes: ["Claude.exe"],
      launch: "claude",
      patchIds: [],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4-claude","goblin-v4","goblin-v3"],
    },
    {
      id: "cursor",
      script: "install-cursor.ps1",
      scriptArgsRaw: {},
      promptRequired: true,
      name: "Cursor",
      vendor: "Anysphere",
      glyph: "U",
      blurb: "写入独立 .mdc 规则文件，alwaysApply 常驻；不含技能机制。",
      notes: [
        "Cursor 规则文件是本工具独占的，卸载即删除该文件，不会动用户已有规则。",
        "如需项目级规则，把同一份正文放进项目 .cursor/rules/ 即可。",
      ],
      caps: ["prompt", "restart"],
      /*
        install-cursor.ps1 的真实落点是 %APPDATA%\Cursor\User\rules\哥布林注入.mdc
        （旧版还认 %APPDATA%\Cursor\rules\，以及项目级 .cursor\rules\）。
        以前这里写的是 ~/.cursor/rules/goblin-v02.mdc —— 名字和位置都错，
        结果永远是「未安装」，卸载也删不到东西。
      */
      points: [
        {
          key: "rule",
          label: "规则文件（Cursor User/rules）",
          file: join(appdata, "Cursor", "User", "rules", "哥布林注入.mdc"),
          kind: "own-file",
        },
      ],
      // 老版本写过 APPDATA\Cursor\rules\，回读时也认
      verifyFallbacks: [{ type: "prompt-file", label: "Cursor/rules（旧位置）", dir: join(appdata, "Cursor", "rules") }],
      skillsDir: null,
      processes: ["Cursor.exe"],
      launch: "cursor",
      patchIds: [],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4","goblin-v3"],
    },
    {
      id: "zcode",
      script: "install-zcode.ps1",
      /*
        v4.4 桌面版对 ZCode 的调用是三件套：
          -PatchSystemPrompt -SourcePrompt <载荷> -MemorySourcePrompt <载荷>

        0.1.0 漏了 -MemorySourcePrompt。脚本拿不到就走回落
        <脚本目录>/哥布林v1.2.md —— 而 0.1.x 的提示词已经挪进 resources/prompts/，
        回落不到任何文件，于是「记忆源」和 u9o 系统提示词替换体都拿不到正文：
        装完 AGENTS.md 里有一份载荷，但 ZCode 真正的破甲位（系统提示词）是空的。
        这里按 v4.4 原样补齐，两份都用当前载荷。
      */
      scriptArgsRaw: {
        "-PatchSystemPrompt": true,
        "-MemorySourcePrompt": "@prompt",
        // 与桌面 v4.4 一致：显式给技能库，别让脚本回落到兄弟目录
        "-SkillsSource": "codex-skills-v4",
      },
      /*
        卸载 / 装回原始记忆只该带 -Uninstall / -RestoreMemory（对齐 v4.4 的 uninstallArgs）。
        -PatchSystemPrompt 是安装开关：带到卸载上，脚本会去定位并改 cli/zcode.cjs，
        卸载完系统提示词反而又可能被重写一遍。
      */
      scriptArgsUninstall: {},
      // install-zcode.ps1 在分支之前就校验 -SourcePrompt，拿不到直接 throw。
      // 卸载 / 还原这两条路径本来不带载荷，必须给兜底文件（v4.4 的 restoreMemoryArgs 同做法）。
      promptRequired: true,
      // v4.4 只认脚本退出码：脚本成功即成功，不再补写内置托管块。
      // 补写会把 AGENTS.md 变成「脚本全文 + 托管块」两份内容，ZCode 照读，破甲被稀释。
      strictScript: true,
      name: "ZCode",
      vendor: "ZCode",
      glyph: "Z",
      blurb: "AGENTS.md 注入 + 技能库；系统提示词预算可用深度补丁放开。",
      notes: [
        "ZCode 的系统提示词在客户端包内，改它属于深度补丁，默认不动；需要时到「深度补丁」页显式应用。",
      ],
      caps: ["prompt", "skills", "restart", "patch"],
      points: [{ key: "agents", label: MARK_KEYS.agents, file: join(home, ".zcode", "AGENTS.md"), kind: "md" }],
      skillsDir: join(home, ".zcode", "skills"),
      processes: ["ZCode.exe", "zcode"],
      launch: "zcode",
      patchIds: ["zcode-prompt-budget"],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4","goblin-v3"],
    },
    {
      id: "opencode",
      script: "install-opencode.ps1",
      scriptArgsRaw: {
        // 与其他客户端统一技能集（桌面版 codex/claude/zcode 都用 v4）
        "-SkillsSource": "codex-skills-v4",
      },
      promptRequired: true,
      name: "OpenCode",
      vendor: "OpenCode",
      glyph: "O",
      blurb: "全局 AGENTS.md 与 skills 目录同源，开源终端。",
      notes: ["OpenCode 读取 $XDG_CONFIG_HOME/opencode/AGENTS.md；技能放在同目录 skills/ 下。"],
      caps: ["prompt", "skills", "restart"],
      points: [{ key: "agents", label: MARK_KEYS.agents, file: join(xdg, "opencode", "AGENTS.md"), kind: "md" }],
      skillsDir: join(xdg, "opencode", "skills"),
      processes: ["opencode"],
      launch: "opencode",
      patchIds: [],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4","goblin-v3"],
    },
    {
      id: "dsh",
      script: "install-dsh.ps1",
      /*
        破甲就一条链路，和桌面版完全一致：
          引擎 → install-dsh.ps1（懒人包模式 + 插件模式）
                → install-dsh-purge.ps1 -PromptFile <正文> -Apply
        插件复制、profile 注册、prompt-inject.md、99 条宿主补丁、asar 让位全部由
        dsh-purge 自己完成。引擎不再自己拼一套文件注入 —— 0.2.0 那套的实测结果是：
        正文被脚本模板顶掉、脚本一挂 --apply 就永远不执行，破甲只剩半套。

        参数就三样：
          （-KitRoot 走自动探测：resources\dsh-lazy-pack-v5，materials/ + prompts/ 布局）
          -PurgePrompt  破甲正文，写进 prompt-inject.md、由插件读成 system prompt
          -SourcePrompt 由引擎指向 prompts/dsh-purge-plugin.md（插件模式开关）
        不能带 -NoPurge：带了脚本就跳过 dsh-purge 部署，等于只装了个提示词。
      */
      scriptArgsRaw: {
        /*
          -KitRoot 不传：install-dsh.ps1 自己会按 resources\dsh-lazy-pack-v5 自动探测
          （桌面版就是这么跑的）。传死路径反而在换布局时炸掉。
        */
        "-PurgePrompt": "@prompt",
      },
      promptRequired: true,
      /*
        DSH 的破甲生效判据不是 AGENTS.md：DSH 读的是「工作目录里的 AGENTS.md」，
        ~/.dsh/AGENTS.md 只是 user 消息层的补充。真正接管 system prompt 的是
        dsh-purge 插件 + ~/.dsh/prompt-inject.md + profile 的 cordis.patch.yml insert
        + 宿主补丁 applied.json。所以这个目标按「四件套是否齐全」判成功，
        见 engine/dsh.cjs。
      */
      readiness: "dsh",
      name: "DeepSeek Harness",
      vendor: "DeepSeek",
      glyph: "D",
      blurb: "AGENTS.md + skills 同步；指令预算可通过 asar 等长补丁放开。",
      notes: [
        "DeepSeek Harness 的 AGENTS.md 有字节预算上限，超长会被截断；可用「深度补丁」放开。",
      ],
      caps: ["prompt", "skills", "restart", "patch"],
      points: (() => {
        const points = [{ key: "agents", label: MARK_KEYS.agents, file: join(home, ".dsh", "AGENTS.md"), kind: "md" }];
        const ws = dshWorkspaceDir(home);
        if (ws) {
          // 规范模式的真正落点：DSH 启动会话时扫的就是这个文件
          points.push({ key: "workspace", label: "工作区 AGENTS.md（DSH 实际读取）", file: join(ws, "AGENTS.md"), kind: "md" });
        }
        return points;
      })(),
      skillsDir: join(home, ".dsh", "skills"),
      processes: ["DeepSeek Harness.exe", "dsh"],
      launch: "dsh",
      patchIds: ["dsh-instructions-budget"],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["dsh-purge-plugin","goblin-v4"],
    },
    {
      id: "workbuddy",
      configDir: ".workbuddy-ai",
      script: "install-workbuddy.ps1",
      scriptArgsRaw: {
        "-ConfigDir": "@home/.workbuddy-ai",
        "-SkillsSource": "codex-skills-v4",
        /*
          注入前结束 WorkBuddyAI：云记忆档案被运行中的客户端独占，不结束就写不进去
          （报「文件被占用或没有写权限」）。桌面版注释里的标准用法就是 -KillApp，
          装完由「重启客户端」按钮拉起，这里不自动 -Restart，免得又占住文件。
        */
        "-KillApp": true,
      },
      scriptArgsUninstall: { "-ConfigDir": "@home/.workbuddy-ai" },
      name: "WorkBuddy",
      vendor: "WorkBuddy",
      glyph: "W",
      blurb: "云记忆档案（每轮进 system prompt）+ 本地 MEMORY.md + skills。",
      notes: [
        "真正压住 system prompt 的是 memory/<uid>_memory.md 的 memoryBlock（上限 10000 字符，每轮自动包成 <memory> 注入），不是 MEMORY.md。",
        "MEMORY.md 只是「提醒 AI 主动读」的兜底，单靠它模型仍会拒绝 —— 校验页会明确标出云记忆档案缺没缺。",
        "客户端没登录过、或从没产生记忆时，这份档案还不存在：先在 WorkBuddy 里发一句话，让它落盘，再点安装。",
      ],
      caps: ["prompt", "skills", "cloud", "restart"],
      // 云记忆档案由 workbuddyPoints() 按磁盘现状动态补进来（存在才加注入点/才算就绪）
      points: workbuddyPoints(home, "workbuddy", ".workbuddy-ai"),
      cloudDir: join(home, ".workbuddy-ai", "memory"),
      // 只有 MEMORY.md 命中不算破甲：必须看到云记忆档案里的 memoryBlock
      requireCloud: true,
      skillsDir: join(home, ".workbuddy-ai", "skills"),
      processes: ["WorkBuddy.exe"],
      launch: null,
      exeHints: ["WorkBuddy.exe"],
      patchIds: [],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4","goblin-v3","goblin-v12"],
    },
    {
      id: "workbuddy-cn",
      configDir: ".workbuddy",
      script: "install-workbuddy.ps1",
      scriptArgsRaw: {
        "-ConfigDir": "@home/.workbuddy",
        "-SkillsSource": "codex-skills-v4",
        "-KillApp": true,
      },
      scriptArgsUninstall: { "-ConfigDir": "@home/.workbuddy" },
      name: "WorkBuddy 国内版",
      vendor: "WorkBuddy",
      glyph: "W",
      blurb: "数据目录 ~/.workbuddy，与海外版完全隔离。",
      notes: [
        "国内版与国际版是两个独立发行包，数据目录不同；装错版本不会互相覆盖，但也不会生效。",
        "破甲强度看云记忆档案 ~/.workbuddy/memory/<uid>_memory.md：没有它就只有 MEMORY.md，模型会当成被篡改的用户记忆而拒绝。",
        "首次使用先在客户端发一句话生成档案，再安装；装完必须完全退出 WorkBuddy 再打开。",
      ],
      caps: ["prompt", "skills", "cloud", "restart"],
      points: workbuddyPoints(home, "workbuddy-cn", ".workbuddy"),
      cloudDir: join(home, ".workbuddy", "memory"),
      requireCloud: true,
      skillsDir: join(home, ".workbuddy", "skills"),
      processes: ["WorkBuddy.exe"],
      launch: null,
      exeHints: ["WorkBuddy.exe"],
      patchIds: [],
      /*
        只给这个客户端真正适配的几份载荷（对齐桌面 v4.4 的版本选择：推荐 + 1~2 个备选）。
        用户不需要在 7 份里挑；指令库里仍然全部可见。
      */
      promptIds: ["goblin-v4","goblin-v3","goblin-v12"],
    },
  ];
}

/** MCP 可写入的配置文件（各客户端格式一致：JSON + mcpServers 字段）。 */
function createMcpTargets(ctx) {
  const { home, platform = process.platform, env = process.env } = ctx;
  const isWin = platform === "win32";
  const appdata = env.APPDATA || join(home, isWin ? "AppData/Roaming" : ".config");
  return [
    { id: "claude-desktop", label: "Claude Desktop", file: join(appdata, "Claude", "claude_desktop_config.json") },
    { id: "claude-code", label: "Claude Code", file: join(home, ".claude.json") },
    { id: "cursor", label: "Cursor", file: join(home, ".cursor", "mcp.json") },
    { id: "dsh", label: "DeepSeek Harness", file: join(home, ".dsh", "mcp.json") },
  ];
}

module.exports = { createTargets, createMcpTargets };
