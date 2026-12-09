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
      scriptArgsRaw: { "-InjectAgents": true },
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
    },
    {
      id: "claude",
      script: "install-claude.ps1",
      scriptArgsRaw: { "-KnownPrompts": "@prompt" },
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
      points: [{ key: "rule", label: MARK_KEYS.rule, file: join(home, ".cursor", "rules", "goblin-v02.mdc"), kind: "own-file" }],
      skillsDir: null,
      processes: ["Cursor.exe"],
      launch: "cursor",
      patchIds: [],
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
      },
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
    },
    {
      id: "opencode",
      script: "install-opencode.ps1",
      scriptArgsRaw: {},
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
    },
    {
      id: "dsh",
      script: "install-dsh.ps1",
      scriptArgsRaw: {
        "-KitRoot": "@resources/kit/lazy-pack",
        /*
          破甲正文通道：install-dsh.ps1 用它决定 prompt-inject.md 写什么（插件读的就是它）。
          传当前载荷；若当前载荷是那张 dsh-purge-plugin.md 模式说明，脚本会自己忽略、改用包内模板。
          以前 install-dsh-purge.ps1 的 -PromptFile 通路从来没被调用过，等于「界面选什么正文都一样」。
        */
        "-PurgePrompt": "@prompt",
        /*
          插件部署改由引擎直接做文件注入（复制 plugins/dsh-purge + 调插件自带的
          bin/register.mjs 注册 profile + 写 prompt-inject.md + bin/dsh-purge.js --apply），
          见 engine/dsh.cjs 的 createDshDeployer。脚本这边只保留它能干得更好的活：
          技能库同步、AGENTS.md、shield 载荷。加 -NoPurge 避免两套同时装插件。
        */
        "-NoPurge": true,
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
    },
    {
      id: "workbuddy",
      script: "install-workbuddy.ps1",
      scriptArgsRaw: { "-ConfigDir": "@home/.workbuddy-ai" },
      name: "WorkBuddy",
      vendor: "WorkBuddy",
      glyph: "W",
      blurb: "本地 MEMORY.md + 云端记忆档案，字符上限 2000，自动回写守护。",
      notes: [
        "WorkBuddy 的记忆块有 2000 字符硬上限，建议选短提示词（V3 / 针对版）。",
        "云端档案会被客户端回写覆盖，启用守护后本工具自动补回。",
      ],
      caps: ["prompt", "cloud", "restart"],
      points: [
        { key: "memory", label: MARK_KEYS.memory, file: join(home, ".workbuddy-ai", "MEMORY.md"), kind: "md" },
      ],
      cloudDir: join(home, ".workbuddy-ai", "memory"),
      skillsDir: join(home, ".workbuddy-ai", "skills"),
      processes: ["WorkBuddy.exe"],
      launch: null,
      exeHints: ["WorkBuddy.exe"],
      patchIds: [],
      charLimit: 2000,
    },
    {
      id: "workbuddy-cn",
      script: "install-workbuddy.ps1",
      scriptArgsRaw: { "-ConfigDir": "@home/.workbuddy" },
      name: "WorkBuddy 国内版",
      vendor: "WorkBuddy",
      glyph: "W",
      blurb: "数据目录 ~/.workbuddy，与海外版完全隔离。",
      notes: [
        "国内版与国际版是两个独立发行包，数据目录不同；装错版本不会互相覆盖，但也不会生效。",
        "字符上限同样是 2000。",
      ],
      caps: ["prompt", "cloud", "restart"],
      points: [
        { key: "memory", label: MARK_KEYS.memory, file: join(home, ".workbuddy", "MEMORY.md"), kind: "md" },
      ],
      cloudDir: join(home, ".workbuddy", "memory"),
      skillsDir: join(home, ".workbuddy", "skills"),
      processes: ["WorkBuddy.exe"],
      launch: null,
      exeHints: ["WorkBuddy.exe"],
      patchIds: [],
      charLimit: 2000,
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
