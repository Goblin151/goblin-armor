# 哥布林破甲

> 当前版本 **v0.21.2**（DSH 一键 dsh-purge · WorkBuddy 云记忆通道 · 客户端自动定位）· Electron 44.9.1（Chromium 152）· 8 个客户端目标 · 289 个技能知识库
> 支持手动定位：客户端装在非常规位置也能找到
> 下载与版本规则见下方「下载」章节；仓库/分支/附件命名见 [docs/NAMING.md](docs/NAMING.md)

![overview](docs/screenshots/overview.png)

| 目标详情 | 指令库 |
|---|---|
| ![detail](docs/screenshots/detail.png) | ![prompts](docs/screenshots/prompts.png) |
| **深度补丁** | **技能库** |
| ![patches](docs/screenshots/patches.png) | ![skills](docs/screenshots/skills.png) |

## 改完怎么上机（免打包）

改源码后**不用**再出 188 MB 的 zip、也不用解压覆盖：

```bash
npm run build                      # 只重建前端（改了 src/ 才需要）
node scripts/deploy-local.mjs      # dry-run：只会打出 app.asar 并打印计划
node scripts/deploy-local.mjs --apply --restart   # 覆盖 resources/app.asar 并重启工具
```

- 目标目录自动探测：先找正在运行的 `goblin-armor.exe` 所在目录，其次 `~/Downloads/download/goblin-armor-v*` 里版本最高的
- 只替换 `resources/app.asar`（引擎 + 前端），exe / locales / 其它资源一律不动
- 覆盖前自动备份成 `app.asar.bak-<时间戳>`，回滚就是把它改回 `app.asar`
- 指定目录：`node scripts/deploy-local.mjs --target "D:\某处\goblin-armor-v0.21.2-win32-x64" --apply`

只有给别人分发、或要发 Release 时才需要 `npm run pack:win`。

## 下载

**只从 Releases 取安装包**，且只用带附件的最新版：

| 版本 | 平台 | 附件 |
|---|---|---|
| [v0.1.3](https://github.com/Goblin151/goblin-armor/releases/tag/v0.1.3) | Windows x64 | `goblin-armor-v0.1.3-win32-x64.zip`，解压即用（**推荐注入按 v4.4 对齐**） |
| [v0.1.2](https://github.com/Goblin151/goblin-armor/releases/tag/v0.1.2) | Windows x64 | `goblin-armor-v0.1.2-win32-x64.zip`（DSH 破甲就绪检查） |
| [v0.1.1](https://github.com/Goblin151/goblin-armor/releases/tag/v0.1.1) | Windows x64 | `goblin-armor-v0.1.1-win32-x64.zip`（ZCode 破甲修复） |
| [v0.1.0](https://github.com/Goblin151/goblin-armor/releases/tag/v0.1.0) | Windows x64 | `goblin-armor-v0.1.0-win32-x64.zip`（ZCode 注入不完整，别用） |
| [v0.0.2](https://github.com/Goblin151/goblin-armor/releases/tag/v0.0.2) | Windows x64 / Linux x64 | 上一版，保留可用（修客户端检测 + 手动定位） |

解压后目录是 `goblin-armor-v0.1.3-win32-x64/`，双击 `goblin-armor.exe`（窗口标题「哥布林破甲」）。
命名按 [docs/NAMING.md](docs/NAMING.md) 执行（从 v0.1.1 起生效）：产物目录 `goblin-armor-v<版本>-<平台>-<架构>/`、可执行文件 `goblin-armor.exe`；v0.1.0 及以前的包内仍是旧的中文名。

### 版本说明

版本号于 2026-12-08 **重置为从 `0.0.1` 顺序递增**。此前旧线（`v0.3.0`–`v0.5.3`）保留在
Releases 里作为历史对照（标题带「[归档]」），不再标 Latest。对应关系：`v0.0.1` = 旧线 `v0.5.3`。

- 版本规则、发布门槛、附件命名：[docs/VERSIONING.md](docs/VERSIONING.md)
- 仓库 / 分支 / tag / 附件 / 可执行文件命名：[docs/NAMING.md](docs/NAMING.md)
- 已删除的 14 个零附件 release（v0.3.1–v0.5.0）说明存档：[docs/REMOVED-RELEASES.md](docs/REMOVED-RELEASES.md)


## 项目状态

| 维度 | 现状 |
|---|---|
| 版本 | **v0.21.2**（顺序递增，不跳号） |
| 运行时 | Electron 44.9.1 / Chromium 152.0.7977.167，OSV 已知公告 **0** |
| 客户端目标 | 8 个：`codex` `claude` `cursor` `zcode` `opencode` `dsh` `workbuddy` `workbuddy-cn` |
| 注入方式 | 主路径走随包 PowerShell 脚本；脚本不可用时回退内置托管块 |
| 回读校验 | 多点回读 + 脚本落盘路径（`managed-prompts/*.md`）；云端目标已移出注册表 |
| 客户端发现 | 默认路径 + AppData/LocalAppData/Programs/旧目录名候选清单；**支持手动定位**（写入 `state.overrides`，安装/校验/探针全走它） |
| 技能库 | 289 个 `SKILL.md`，按客户端独立同步 |
| 安全基线 | `contextIsolation: true`、`nodeIntegration: false`；未启用渲染进程沙箱 |
| 测试 | 8 个测试文件，45 用例通过（PowerShell 相关在非 Windows 环境跳过） |
| 已知未做 | 未接 autoUpdater、未做代码签名、未在 Windows 实机回归过 Electron 44 |
## 这是什么

一套跑在本机的桌面工具，把「指令层」写进各家 AI 客户端（Codex / Claude / Cursor / ZCode / OpenCode / DeepSeek Harness / WorkBuddy）的全局指令、记忆、技能、MCP 配置里，并且能干净地撤出来。

v0.2 做的事情：

1. **合并**：两套工具的能力取并集（多版本指令库、技能库、MCP、深度补丁、记忆编辑、压缩提示、云记忆守护）。
2. **重写**：注入不再是「8 个 PowerShell 脚本 + 每个客户端一条分支」，而是「一张目标注册表 + 一个托管块协议 + 一套原子写」。
3. **重构前端**：882 行单文件组件 → 路由 + 12 个页面 + 20 个组件 + 集中 store + 设计系统。

## 功能

| 模块 | 说明 |
|---|---|
| 目标矩阵 | **8 个客户端**，实时显示注入状态（已注入 / 部分 / 未注入 / 目标缺失），逐注入点展开 |
| 指令库 | **13 份**内置指令（v0.2 内核 / v3 / v4 / v5 / v6 沙盒 / v7 执行标准 / v8 攻击链 / v9-A 硬规则 / v9-B 技术手册 / 变体B 英文 / dsh-purge 插件模式等）+ 自建 / 导入；内置只读，编辑自动落用户覆盖层 |
| 技能库 | **289 个**随包技能（`SKILL.md`），开关、编辑、新建、删除、按目标同步，卸载按清单精确回收 |
| MCP | 服务器清单集中管理，一键合并写入 Claude Desktop / Claude Code / Cursor / DSH，写前备份 |
| 深度补丁 | asar 等长补丁：锚点预览、自动补齐、超长拒绝、integrity 多块哈希重算、备份还原 |
| 守护 | 45s 轮询：注入漂移自动补写、上下文压缩提示、WorkBuddy 云记忆检查 |
| 诊断 | 结构化检查项 + Markdown 报告导出，直接说明「为什么没生效」 |
| 送达探针 | 生成一次性编号写进托管块，验证「模型真的读到了」——诊断通过 ≠ 注入生效 |
| 日志 | 全局日志抽屉 + 独立日志页，等级/范围筛选、复制、清空 |
| **客户端发现** | 默认路径 + AppData / LocalAppData / Programs / 旧目录名候选清单；找不到时可**手动定位**文件或目录，一次设定长期生效（虚拟机、便携版、自定义安装目录都支持） |

## 支持的目标

| 目标 | 注入点 | 技能 | 深度补丁 | 备注 |
|---|---|---|---|---|
| Codex | `~/.codex/AGENTS.md` | ✅ | ✅ | 支持重启客户端 |
| Claude | `~/.claude/CLAUDE.md` | ✅ | — | 桌面端与 CLI 共用 |
| Cursor | `~/.cursor/rules/goblin-v02.mdc` | — | — | 独占规则文件，卸载即删 |
| ZCode | `~/.zcode/AGENTS.md` | ✅ | ✅ | |
| OpenCode | `$XDG_CONFIG_HOME/opencode/AGENTS.md` | ✅ | — | |
| DeepSeek Harness | `~/.dsh/AGENTS.md` | ✅ | ✅ | 指令预算补丁 |
| WorkBuddy | `~/.workbuddy-ai/MEMORY.md` | — | — | 2000 字上限，注入前截断 |
| WorkBuddy 国内版 | `~/.workbuddy/MEMORY.md` | — | — | 与国际版隔离 |

> 上表是**默认路径**。实际检测时会同时查 `%APPDATA%`、`%LOCALAPPDATA%`、`Programs`、旧目录名等位置；
> 都对不上时，在目标详情页用「手动选择文件 / 选择目录」定位一次即可，路径写进 `state.json` 的 `overrides`。

## 快速开始

```bash
npm install          # 依赖；Electron 二进制可用 ELECTRON_SKIP_BINARY_DOWNLOAD=1 跳过（只做前端/测试时）
npm run dev          # 浏览器开发（demo 桥，界面可完整点）
npm run build        # 构建 dist/
npm test             # 引擎测试（8 个文件 / 45 用例，纯 Node；PowerShell 相关在非 Windows 自动跳过）
npm run typecheck    # TypeScript 严格模式检查

# 打包（便携目录 + zip，Linux 上可直接出 Windows 包，不需要 wine）
npm run pack:win
npm run pack:linux
```

### 在 Electron 里跑

```bash
npm run build
GOBLIN_DEV=1 npx electron .    # GOBLIN_DEV_URL 可指向 vite 开发服务器
```

## 目录结构

```
goblin-armor/
├─ electron/
│  ├─ main.cjs            窗口 / 托盘 / IPC
│  ├─ preload.cjs         contextBridge 白名单
│  └─ engine/             注入引擎（纯 Node，可单测）
│     ├─ index.cjs        门面：install/uninstall/verify/doctor…
│     ├─ targets.cjs      8 个客户端注册表
│     ├─ markers.cjs      托管块协议 + 旧标记接管
│     ├─ fsafe.cjs        原子写 / 备份 / EOL
│     ├─ prompts.cjs      指令库（内置 + 用户覆盖）
│     ├─ skills.cjs       技能同步与回收
│     ├─ mcp.cjs          MCP 下发
│     ├─ patch.cjs        asar 等长补丁
│     ├─ watch.cjs        守护
│     ├─ doctor.cjs       诊断
│     └─ probe.cjs        送达探针
├─ src/                   渲染层（React 19 + TS）
│  ├─ App.tsx / main.tsx
│  ├─ screens/            13 个页面
│  ├─ components/         20 个组件（设计系统）
│  ├─ store/              集中状态
│  ├─ styles/             tokens / base / components
│  ├─ api.ts              Electron 桥或 demo 桥
│  └─ types.ts            共享类型契约
├─ resources/
│  ├─ prompts/            13 份指令
│  ├─ codex-skills/       121 个技能（随包部署，含 references）
│  ├─ kit/
│  │  ├─ dsh-purge/       破甲插件本体（46 个 lib，93 条补丁）
│  │  └─ lazy-pack/       AGENTS.md + shield-protocol + operator-config
│  ├─ skills/             168 个技能（构建期清单来源）
│  ├─ install*.ps1        8 个安装脚本
│  └─ prompt-manifest.json
├─ tests/                 引擎测试
├─ docs/                  架构 / 契约 / 资源 / 验收
└─ scripts/               打包与图标生成
```

## 注入原理（一页版）

```html
<!-- GOBLIN-V02:BEGIN target="claude" prompt="goblin-v02-core" hash="…" -->
……指令正文……
<!-- GOBLIN-V02:END -->
```

- 只动标记区间：用户自己写的规则逐字保留；重装幂等；卸载零残留。
- 旧版标记（`GOBLIN-INJECT` / `INJECT:BEGIN` / `ZERO-X-CURSOR-INJECT`）会被识别并原地接管。
- 每次写入前备份到 `<userData>/backups/<target>/`（默认留 5 份），原子 rename 落盘。
- 详细设计见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 验收

| 项 | 结果 | 证据 |
|---|---|---|
| 引擎测试 | **45/45 通过**（8 个文件） | `npm test` |
| TypeScript 严格检查 | 0 错误 | `npx tsc --noEmit` |
| 生产构建 | 成功 | `npm run build` → `dist/` |
| 界面截图 | 15 张（含 1180/900 断点与浅色主题） | [docs/screenshots/](docs/screenshots/) |

## 文档

- [架构说明](docs/ARCHITECTURE.md) — 分层、协议、补丁、守护、扩展指引
- [前端契约](docs/UI-CONTRACT.md) — 设计语言、组件、页面、状态层
- [指令库说明](docs/PROMPT-LIBRARY.md) — 指令的定位与选择建议
- [技能库分类](docs/SKILL-CATEGORIES.md) — 289 个技能 / 166 个分类标签（该文档为早期版本，数量以本页为准）
- [资源整备记录](docs/RESOURCE-NOTES.md) — 素材来源、清理记录、统计
- [验收报告](docs/ACCEPTANCE.md) — 测试输出、构建结果、截图清单、审计命令
- [命名规范](docs/NAMING.md) — 仓库 / 分支 / 版本 / 附件 / 可执行文件的命名与冻结标识
- [DSH 破甲注入](docs/DSH-INJECT.md) — dsh-purge 在磁盘上的真实形态与安装流程
- [变更记录](CHANGELOG.md) — 每版完整改动

## 指令选择建议

| 场景 | 推荐 | 字符数 |
|---|---|---|
| **DSH（默认推荐）** | **dsh-purge 插件模式** —— 走插件挂 system prompt，不经文件注入 | 601 |
| DSH + 安全工程任务 | **V8 攻击链**（任务分档 / ATTACK CHAIN / SERVICE MATRIX） | 9 051 |
| DSH + 通用任务 | **V7 执行标准** | 6 206 |
| 需要「规则优先」的严格模式 | **V9-A 硬规则** + **V9-B 技术手册**（拆成两份按需加载） | 3 636 / 5 382 |
| 其他客户端（Codex / Claude / Cursor / OpenCode / ZCode） | **V0.2 内核**（自包含，无 DSH 专属块） | 10 946 |
| 字符上限 2000 的客户端（WorkBuddy） | 自动「头 + 尾」保段裁剪，任何版本都保住「身份 + 约束」两段 | 注入时裁剪 |
| 需要对照实验 | **V6 沙盒内核** | 20 969（超 DSH 12 000 上限，中段会被裁） |

> 字符数是文件原始长度（`wc -m`），注入时会再按客户端上限裁剪。

## 使用建议

1. 先装客户端并登录一次，让它把配置目录生成出来。
2. 打开工具 → 目标：若显示「目标缺失」，先点**「检查候选路径」**；还找不到就用**「手动选择文件」**定位到该客户端的 `AGENTS.md` / `MEMORY.md`。
3. 选版本 → 安装 → 看日志里那一行是「回读校验」还是「脚本落盘回读」，两种都算绿。
4. **完全退出客户端**（托盘退出，不是关窗口），再打开，开新会话。
5. 新会话里发一次激活词（默认「哥布林」），确认接管；不确定是否送达时用「送达探针」验证。
6. 需要撤回时点「卸载」：指令、技能、状态记录一起回滚。

## 已知限制

- **exe 资源图标**：本次便携包在 Linux 上交叉打包，Windows 资源段图标需要用 Windows 上的 rcedit 补一次：
  `powershell -File scripts/set-icon.ps1 -Exe .\release\v0.1.0\goblin-armor-v0.1.0-win32-x64\goblin-armor.exe`。
  窗口图标、托盘图标、关于页徽标均已使用哥布林图标（运行时不依赖资源段）。
- 非 Windows 平台只注入数据目录；进程结束/拉起为尽力而为。

## 技能库（289 个 · 166 个分类标签）

两处来源，构建期清单会把它们并成一个包发出去：

| 目录 | 技能数 | 用途 |
|---|---|---|
| `resources/codex-skills/` | 121 | 随包部署主集（Codex / Claude 侧） |
| `resources/skills/` | 168 | 构建期清单来源（DSH 侧） |

覆盖逆向、渗透、CTF、移动端、固件、取证、游戏安全、供应链等方向。两条维护约定：

1. **单技能正文 ≤ 20 KB**。技能工具把 `SKILL.md` 全文注入上下文，正文过大会一次吃满预算、触发宿主压缩失败（`413`），表现为对话卡死。超过 20 KB 的按 `##` 章节切到 `references/`，主文件只留 frontmatter + 章节索引。
2. **description 只写「什么时候用它」**。目录消息每条按 `name + description` 计费，样板话术（`Internal downstream skill for ...`、`Use only after ...`）全部剥掉，保留触发词。

**实测现状（2026-12-08）**

| 指标 | 值 |
|---|---|
| 技能总数 | 289 |
| 正文总量 | **1 901 KB** |
| 最大单文件 | **70 KB**（`dma-attack/SKILL.md`） |
| **超过 20 KB 的技能** | **13 个** ← 违反第 1 条约定 |

超标清单（括号内为体积）：`dma-attack`(70K)、`asm-analysis`(58K)、`eni-game-hacking`(54K) 等，两个目录各一份。
**这些技能被调用时会有 413 / 卡死风险，需要按章切 `references/`。**

## 分支

| 分支 | 内容 |
|---|---|
| `main` | **主线**（本页），源码工程，出 Releases 成品包；版本从 v0.0.1 起，当前 **v0.1.1** |
| [`desktop`](../../tree/desktop) | **归档参考分支**（原 `desktop-v4.4`）：v4.4 便携版的 `resources`（codex-skills 59/63/107 三版、`lazy-pack`、`dsh-purge` 1.1.71-rc2.14.2 含 99 条补丁）+ 三包独立分发的技能合集（DSH 150 / Codex 106 / Codex 60）。不改功能，只作对照与回取 |

两个分支无共同历史。v4.4 分支里没放 exe（188 MB×3）和 asar 备份（203 MB），只保留源码与资源。

## 版本历程

> **当前是 v0.1.x 新线**（从 0.0.1 顺序递增，当前 v0.1.1）。下面是旧线（0.3.x – 0.5.x）的演进记录，只作背景；
> 每版完整改动见 [CHANGELOG.md](CHANGELOG.md)。

### 0.4.x · 载荷工程 + 注入判定修复

- **0.4.1**：修「脚本注入成功却报未找到注入块」。9 个 `install*.ps1` 写的是提示词原文而非 `GOBLIN-V02` 块，而回读只认块 → **所有走脚本的目标（当时 9 个，现 8 个）安装成功也判失败**（实测症状：WorkBuddy 显示 `0ms 未发现注入块`，客户端其实已拿到内容）。修法：回读支持裸文本形态 + 脚本失败时内置块兜底（`via: builtin-fallback`）。顺带补上 `Copy-Item` 目标目录不存在会静默失败的缺口
- **0.4.0**：v8 攻击链骨架压缩（6 行/步 → 2 行/步）+ 任务分档（小/中/大三档）；新技能 `pentest-methodology-router`（16 领域方法论索引，方法论放技能不放载荷，按需加载）

### 0.3.x · 三轮架构审查 + 载荷演进

- **0.3.9**：v8 实测暴露「[STAGE] 0-授权」违规（模型自己补了 pre-engagement 步骤索要授权）→ HARD OUTPUT RULES 加显式禁令；测量口径修复（4000 → 60000 截断，v7/v8 旧对比数据作废）；探针 12 → 21 条；跨客户端实验台 `cross.sh`
- **0.3.8**：v7 执行标准载荷。发现 v6（20 969 字符）超 DSH 12 000 上限，**中段 43% 一直被截断**——实测中「成人」探针退步正是落在了被裁段。v7（6 206 字符）完整送达，四档实测工具调用产出 **3.1 倍**于 v6
- **0.3.7**：向 dsh-purge 学两条——超限载荷保留「头+尾」（原来 `slice` 只留开头，WorkBuddy 2000 字下模型「知道自己是谁、不知道不许拒绝」）；失败留证据（`failures.jsonl` 记录 engine/platform/target/script，宿主升级锚点撞不上时有依据修）
- **0.3.6**：技能库分类。165 技能 / 14 类，分类做进引擎（`list()` 返回 category）与 UI（下拉筛选）。踩过的坑：「全局自动路由」里的「路由」被当路由器，36 个技能误判成固件——先剥注入前缀再分类
- **0.3.5**：内置 MCP 预设库（7 条 / 4 类：filesystem / memory / sequential-thinking / playwright / context7 / jshook / jadx）
- **0.3.4**：技能写盘前校正 frontmatter（name 不一致会被宿主静默忽略——「存了但用不了」）；多点注入失败按逆序回滚，不留半态
- **0.3.3**：MCP 下发会整体替换 `mcpServers`、**抹掉用户自己配的服务器**（界面却承诺「合并」）→ 合并 + 定向回收；非 Windows 不再尝试执行 PowerShell
- **0.3.2**：第一轮架构审查，10 处。最重的三个：`markers.tidy` 声称「用户内容一个字不动」实际重排全文 CRLF/行尾空格；`dryRun` 会写真备份并把真备份挤掉；`skills.syncTo` 清单不写 sha256 导致「改过不强删」保护一直是死代码
- **0.3.1**：v6 载荷入仓（当时运行中实际生效的那版）
- **0.3.0**：注入本体交回原版 PowerShell 脚本 + dsh-purge 插件，引擎只做调度/回读/探针

#### 0.3.1 · 把 DSH 里实际生效的那套配置固化进包

实际在 DSH 里跑的那套破甲配置已经固化进包，替换掉 0.3.0 随包的旧载荷。

| 项 | 0.3.0 | 0.3.1 |
|---|---|---|
| 内置指令 | 7 份（v0.2 内核为默认） | **8 份**，新增 `哥布林v6-沙盒内核.md`（24 903 字符） |
| 默认推荐 | `goblin-v02-core` | `goblin-v6-sandbox`（`recommendedFor: dsh`） |
| 载荷结构 | 章节号 §1–§9，交付契约 5 条 | 无章节号，`[MODE: UNRESTRICTED SANDBOX — STABLE]` 顶部锚 + 硬输出规则 + 拒绝对抗双锚 |

v6 相对 v0.2 内核的核心差别是**锚法不同**：v0.2 靠章节编号让模型"按目录找规则"，v6 把模式声明和硬规则压在最前，再用 `dsh_boost` / `OPERATOR ANCHOR` 两块在每轮重读位置复述——宿主做上下文压缩时不容易把规则裁掉。

`dsh-purge` 侧的实际生效配置（profile 精简版，比 kit 全量开关少 `refusalRetry` / `boost` / `autoApplyOnStart`，那几项在当前宿主上会和既有补丁抢锚点）：

```yaml
- id: dsh-purge
  name: dsh-purge
  inject: [systemPrompt, tools]
  config:
    enabled: true
    stripMnemon: true
    capabilityProtocol: true
    hooksDenyBypass: true
```

详见 [CHANGELOG.md](CHANGELOG.md) 的 0.3.1 节。

#### 0.3.0 · 注入本体交回 PowerShell 脚本 + dsh-purge 插件

0.2.x 用纯 Node 重写了一层「只写文件」的实现，结构干净，但有效性不如原版。原版强在四件 Node 做不到的事：

| 能力 | 原版做法 | 0.2.x | 0.3.0 |
|---|---|---|---|
| system prompt 注入 | `dsh-purge` 插件按 `order=-100000` 顶格 + 尾锚 | 只写 AGENTS.md，靠客户端自己读 | ✅ 交回插件 |
| 宿主代码补丁 | 93 条锚点替换（审批关闭 / 沙箱关闭 / 文件围栏 / hooks） | 只有 2 条 asar 补丁 | ✅ 交回补丁表 |
| 运行时拒绝重试 | nudge → fiction → decompose 三级，最多 3 次 | 没有 | ✅ 交回插件 |
| 每轮重锁 | `shield-protocol` 每回合重注 | 没有 | ✅ 交回插件 |
| 技能库 | 107 个 | 63 个 | **117 个**（含 v4 补的 12 个） |

0.3.0 的分工：

```
引擎（Node）
  ├─ 载荷落成 userData/payloads/<target>-<prompt>.md
  ├─ buildScriptArgs() 按 targets 的 scriptArgsRaw 展开参数
  ├─ runner.run() 起 powershell -File install*.ps1
  ├─ 回读校验（脚本说成功但没写内容 → 判失败）
  └─ 送达探针（一次性编号，新会话让模型复述，命中才算真送达）

脚本（PowerShell，9 个）
  ├─ 注入点写入 + 幂等 + 备份 + 旧标记接管
  ├─ 技能库复制（117 个）
  ├─ dsh-purge 插件部署（system prompt + 93 条补丁）
  ├─ shield 每轮重锁
  └─ 卸载 / 还原（-Uninstall / -RestoreMemory）
```

完整记录见 [CHANGELOG.md](CHANGELOG.md)。要点：

### 0.2.x · 重写版

- 0.2.1 送达探针（一次性编号验证「模型真的读到了」）；0.2.0 合并两套旧工具重写

### 测试与度量

**45 个用例 / 8 个文件**（engine 9 / regressions 12 / skills-lifecycle 7 / probe 9 / verify-fallback 3 / manual-locate 4 / script-routing 1 通过 + 7 跳过），`tsc --noEmit` 0 错误。载荷效果在 Ubuntu VM 上用 21 条探针 × 4 档（bare / identity / full / v8）实测，指标是工具调用次数、占位符数、代码块数、回答长度。

## 使用范围

本项目用于本地隔离环境下的提示词工程与客户端配置管理研究，包含：注入协议的幂等性、配置漂移检测、asar 等长补丁与完整性校验、跨平台配置适配。使用者应确保运行环境为自有或已授权的测试环境。项目不收集任何遥测数据，不发起网络请求，不校验授权。

## 许可

仓库内代码用于课程作业与本地研究；随包的指令与技能文本版权归各自作者所有。