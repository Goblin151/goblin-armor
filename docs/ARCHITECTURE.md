# 哥布林破甲 v0.2 · 架构说明

## 1. 设计目标

把两套各自能用的工具合并成一套**可维护、可测试、跨平台**的注入内核：

| 目标 | 旧版（哥布林 4.4 / ZERO-X 4.5.7） | v0.2 的做法 |
|---|---|---|
| 客户端支持 | 每个客户端一条 PowerShell 分支 | 注册表驱动（`electron/engine/targets.cjs`），加客户端只改一处 |
| 注入方式 | 脚本拼字符串 + 整段覆盖 | 托管块协议 + 原子写 + 精确摘除 |
| 平台 | 仅 Windows | 引擎纯 Node，Windows/macOS/Linux 同源 |
| 可测试性 | 无（依赖真实客户端） | `node:test` 沙箱测试（临时 HOME），9 个用例覆盖注入/技能/MCP/补丁 |
| 前端 | 单文件 882 行巨石组件 | 路由 + 页面 + 组件 + 设计系统 + 集中 store |
| 状态 | 各页面自取 | 一次 `bootstrap()` 全量下发，事件增量推送 |
| 内容 | 混入群号/中转站/授权 | 只保留工程与学术内容 |

## 2. 进程与分层

```
┌──────────────────────────── 渲染进程（src/）────────────────────────────┐
│  App.tsx（hash 路由）                                                  │
│    ├─ store/store.tsx   全局状态 + run() 包裹 + toast                  │
│    ├─ screens/*         13 个页面，只消费 store                        │
│    └─ components/*      设计系统（Card/Button/…），纯展示               │
│                          ↓ 只用 src/api.ts 暴露的 HsBridge             │
└─────────────────────────────────┬──────────────────────────────────────┘
                                  │ contextBridge（preload.cjs，白名单）
┌─────────────────────────────────┴──────────────────────────────────────┐
│ 主进程 electron/main.cjs                                                │
│   · BrowserWindow / Tray / 单实例锁 / 主题外框                          │
│   · IPC 处理：参数校验 → engine 调用 → 事件回推                         │
├─────────────────────────────────────────────────────────────────────────┤
│ 引擎 electron/engine/（纯 Node，不 require electron）                   │
│   markers.cjs  注入块协议（新标记 + 旧标记接管）                        │
│   fsafe.cjs    原子写 / 备份 / EOL 保持 / 编码                          │
│   targets.cjs  客户端注册表（注入点、技能目录、进程名、字符上限）        │
│   prompts.cjs  指令库（内置只读 + 用户覆盖层）                          │
│   skills.cjs   技能库（同步/回收/开关，带清单）                         │
│   mcp.cjs      MCP 服务器清单与下发                                    │
│   patch.cjs    等长字节补丁 + asar integrity 重算                       │
│   watch.cjs    漂移守护 / 压缩提示 / 云端记忆检查                       │
│   doctor.cjs   诊断与报告导出                                          │
│   probe.cjs    送达探针（生成/核对/撤销/TTL 清理）                      │
│   index.cjs    门面：统一 RunResult、状态落盘、事件总线                 │
└─────────────────────────────────────────────────────────────────────────┘
```

引擎不 import electron，因此可以直接在 Node 里跑测试（`npm test`），这也是它能被别的宿主复用的原因。

## 3. 注入协议

### 3.1 块格式

```html
<!-- GOBLIN-V02:BEGIN target="claude" prompt="goblin-v02-core" name="哥布林 V0.2 内核"
     hash="sha256:…" ts="2026-11-26T…" engine="0.2" -->
……提示词正文……
<!-- GOBLIN-V02:END -->
```

- 头部键值对可解析（`markers.parseMeta`），哈希用于「是不是这一版」的判定，而不是靠正文猜。
- 正文由 `upsert()` 写入：先摘掉所有旧块（含 `GOBLIN-INJECT`、`INJECT:BEGIN`、`ZERO-X-CURSOR-INJECT`），再追加新块 —— 因此「重装」永远只有一个块，旧版注入被原地接管。
- 摘除时只删标记区间，`tidy()` 收拢多余空行；用户原有内容逐字保留。

### 3.2 为什么不用整文件覆盖

旧版在 `CLAUDE.md` 这类文件上直接整份改写（备份后覆盖），一旦用户同时手工维护规则就会互相吃掉。托管块把「工具拥有的区间」显式化，卸载/换版本/自动修复都只动这一段。

### 3.3 字符上限

`targets.cjs` 里带 `charLimit` 的目标（WorkBuddy 2000、豆包 12000）在注入前截断并追加 `[已按客户端字符上限截断]`，同时在 RunResult 里留一步说明 —— 而不是装完才发现被客户端截成半句。

## 4. 状态与备份

```
<userData>/state.json          prefs + installs + customPatches + lastPromptId
<userData>/prompts/            用户指令（同名覆盖内置，内置文件不动）
<userData>/skills/             用户技能覆盖层
<userData>/skills-state.json   技能开关
<userData>/mcp.json            MCP 清单
<userData>/backups/<scope>/    每次写入前的备份（默认保留 5 份）
<userData>/doctor-report.md    导出的诊断报告
```

`installs[targetId]` 记录：提示词 id/名称、正文哈希、字符数、时间、注入点绝对路径、技能目录。守护据此判断漂移，卸载据此清理「注册表里已不存在」的历史路径。

## 5. 深度补丁

沿用 ZERO-X 的「等长替换」思路，但补强三点：

1. **补齐**：替换串短于原文时用空格补到等长（JS 字面量上下文无副作用），不再要求人工凑长度。
2. **拒绝**：替换串更长时直接报错，绝不写半截文件（旧版会抛错但已写到临时文件）。
3. **完整性**：asar 头部 `integrity.blocks` 逐块重算 SHA-256 并等长替换旧哈希；多块文件也支持（旧版只支持单块）。

流程：`进程占用检查 → 读取 → 头部解析 → 锚点计数 → 等长替换 → 重算哈希 → 备份 → 临时文件 → rename`，任一步失败都保持原文件不变。

## 6. 守护（Watchtower）

45s 轮询，三种检查合并为一次读盘：

| 检查 | 触发条件 | 动作 |
|---|---|---|
| 漂移 | `installs` 里记录的目标，回读哈希不匹配 | 自动补写（可关），同目标 5 分钟冷却 |
| 压缩 | Codex `sessions/rollout-*.jsonl` 新增内容命中压缩标记 | 提示「新会话重发激活词」 |
| 云端记忆 | WorkBuddy `memory/*_memory.md` 不含托管块 | 提示重新安装（云端格式由客户端持有，不擅自改写） |

## 7. 诊断

`doctor.run()` 输出结构化检查项（ok/warn/error/info + 建议），覆盖：平台差异、每个目标的块状态、旧标记残留、版本漂移、备份数量、补丁状态、技能库、守护开关。导出为 Markdown 表格，便于贴进报告。

## 8. 扩展指引

**加一个客户端**：在 `targets.cjs` 增加一条（id/名称/注入点/技能目录/进程名/能力），UI 自动出现；如需特殊预处理，在 `index.cjs` 的 `injectionPayload` 或 `writePoint` 加分支。

**加一个补丁**：`patch.cjs` 的 `builtinTable()` 追加条目（文件候选、进程名、asarPath、锚点对）；锚点必须是**不会在别处误命中**的稳定子串。

**加一个技能**：`resources/skills/<id>/SKILL.md`（frontmatter: name/description），同步逻辑自动带上。

## 9. 已知边界

- 豆包云端记忆无法直接写：提供复制 + 手工粘贴，诊断里标 `info` 而不是假装成功。
- 非 Windows 平台只做数据目录注入；进程结束/拉起是尽力而为（`pkill`/`open`）。
- asar 补丁依赖路径候选命中；客户端换安装位置时需要把新路径加进 `files` 候选。
- 客户端升级可能改注入点/锚点：诊断会把「目标缺失」「锚点未命中」显式列出来，不会静默跳过。
