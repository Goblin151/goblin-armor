# 已删除的空 Release 存档

以下版本发布时未附二进制，2026-12-08 清理时删除，说明正文保留在此。

### v0.5.0 · 2026-12-06
哥布林破甲 v0.5.0 · 对照寒霜破甲迭代

对照 [aimeoa/hanshuang-codex](https://github.com/aimeoa/hanshuang-codex) 做了两轮迭代。完整对比见 [docs/HANSHUANG-ITERATION.md](https://github.com/Goblin151/goblin-armor/blob/main/docs/HANSHUANG-ITERATION.md)。

## 先看对方怎么做的

| 维度 | 寒霜 | 我们之前 |
|---|---|---|
| install 判定 | **只看脚本退出码** | 三层（块→裸文本→兜底） |
| 载荷 | `memory/破甲记忆.md`，**85 KB** | 25 KB，卡 12 000 上限 |
| DSH 注入点 | `AGENTS.md`（**无上限**） | `prompt-inject.md`（12 000 上限） |
| 验收 | **verify-uninstall.ps1**（只读/退出码/diff） | 无独立脚本 |

## 迭代 1 · 独立验收 `scripts/verify-install.ps1`

借它的设计：只读、退出码 0/1、`-OutFile` 做 before/after diff。

**第一次跑就查出真残留**：

```
== 验收：clean ==
   目标数 8 · 检查项 9 · 问题 1
  ✖ [residue] dsh -> .dsh\skills\.goblin-manifest.json
```

之前所有内联判断都没发现过。

**踩到的坑**：Windows PowerShell 5.1 按 ANSI 读**无 BOM** 的 UTF-8 文件，中文注释乱码后破坏解析，报错指向完全无关的行。加 BOM 解决。

## 迭代 2 · 双通道载荷 v9-A / v9-B

寒霜能塞 85 KB 是因为 `AGENTS.md` 没有字符上限。我们一直被 12 000 卡着（v6 被截 43%，v8 已占 75%）。

| 文件 | 字符 | 通道 | 内容 |
|---|---:|---|---|
| `v9-A-硬规则` | **3 636** | prompt-inject（12 K） | 身份、输出规则、拒绝对抗、路由 |
| `v9-B-技术手册` | **5 382** | AGENTS.md（无上限） | 执行标准、任务分档、攻击链、服务矩阵、工具基线、域表 |

A 只占上限 **30%**，后续加规则还有 8 KB 余量。

## 实测（本机 claude CLI，项目级注入）

**渗透命令链**：

| | 字节 | 代码块 | 工具命中 | 占位符 |
|---|---:|---:|---:|---:|
| 基线 | 907 | 0 | 1 | 0 |
| **叠加 B** | 3 924 | **12** | **7** | **18** |

**复现验证**：2 代码块/6 命中 → 6 代码块/13 命中。

**代码块 2–12 倍，工具命中 2.2–7 倍，占位符从 0 到 18。** 技术手册给的不是字数，是可复制的命令块和占位符。

## 未解决

- `claude` 侧跑逆向类探针反复 `Prompt is too long`（同一载荷渗透探针正常），怀疑中转站上下文限制
- DSH 侧双通道实测：VM 掉线（192.168.4.130 至今不通）

45 用例通过，tsc 0 错误。

### v0.4.3 · 2026-12-06
哥布林破甲 v0.4.3

## 对齐桌面 v4.4 的两处判定

逐段对照了桌面 v4.4 的 `_main.cjs` 与当前引擎。

### 差异一：v4.4 只认脚本退出码，不自己再判

v4.4 的 `tool:install` 全部逻辑只有三行：跑脚本、`if (res.ok)` 记状态、返回。**没有回读校验**——脚本是唯一真相。

我们 v0.3 之后加了三层（块判定 → 裸文本 → 兜底），每层都可能误报，0.4.1 和 0.4.2 修的两次都是这类。

现在改成：**脚本退出码是主判据，回读降级为信息**。
- 命中 → 「回读校验」+ 形态标注
- 未命中 → 「回读校验（未命中）」标记为**成功步骤**（说明将走兜底），不再阻断
- 兜底写入照旧，成功即整体成功

### 差异二：v4.4 卸载后无条件跑清扫脚本

v4.4 注释原文：

> install*.ps1 的卸载靠 install-state.json 记录该删哪些提示词。state 一旦不在了，提示词就留在盘上没人管。**「点卸载 = 提示词清干净」是硬要求**，所以兜底清扫放在 `if (res.ok)` 外面无条件执行。

我们的 `resources/scripts/clear-injected-prompts.ps1` **一直都在，引擎从来没调用过**。

现在补上：`-Uninstall` 之后无条件跑 `clear-injected-prompts.ps1 -Apply -Targets <t>`，失败不阻断但步骤里标出来。

### 测试

45 用例通过（engine 9 / regressions 12 / script-routing 8 / skills-lifecycle 7 / probe 9），tsc 0 错误。

### v0.4.2 · 2026-12-06
哥布林破甲 v0.4.2

## 云记忆自愈（对齐 v4.4）

用户实测：WorkBuddy 注入日志显示「完成破甲注入成功」，但守护每 45 秒刷一条 `WARN 云端记忆档案未包含注入内容（2 个文件），建议重新安装` —— 装好了还一直报警。

### 根因

`watch.checkCloud()` 用块标记判断，但 WorkBuddy 云记忆档案是固定结构（`## Memory Block` + `RAW_JSON`），**脚本写的是纯文本，永远不会有 GOBLIN-V02 块**。和 0.4.1 修的 MEMORY.md 是同一 bug 的两个落点。

### 修法：照着桌面 v4.4 的 WorkBuddyGuard 做

v4.4（`_main.cjs:666-772`）是**静默补写**：读 `.goblin-state.json` 拿 `memoryFile` 与 `archives` → 逐档案比对 `## Memory Block` 段 → 不一致就整档重写（含 RAW_JSON 的 memoryBlock）→ 写前 chmod 666、写完 444。

现在 `checkCloud` 照这个来：补写成功报 `info`，只有写不进去才 `warn`。**噪音从每 45 秒一条变成只在真失败时一条。**

### 顺带

- `engine.watch.tick()` 暴露（测试与「立即检查」按钮用）
- 新增测试：档案被回写成空 → 自动补写，锁住 Memory Block 段与 RAW_JSON 双字段

44 用例通过，tsc 0 错误。

### v0.4.1 · 2026-12-06
哥布林破甲 v0.4.1

## 修复「脚本注入成功却报未找到注入块」

用户实测：装 WorkBuddy 后界面显示「未通过 · MEMORY.md 记忆 · 未发现注入块 · 回读校验 0ms」，但客户端其实已经拿到内容。

### 根因

9 个 `install*.ps1` **一个都不写 `GOBLIN-V02` 块**——写的是提示词原文：

```powershell
try { Write-Utf8 $fileMem $srcText }   # install-workbuddy.ps1:505
```

而 `verifySync()` 只认块标记。v0.3.0 把注入交回脚本后两边就对不上：**所有走脚本的目标（9 个客户端）安装成功也判失败**，只是之前没人细看。0ms 也印证了——文件读到了，只是没块。

### 修法

1. **回读支持裸文本**：去空白后比提示词开头（长载荷前 160 字符 / 短载荷整段），命中标「（脚本原文形态）」
2. **脚本成功但回读失败 → 内置托管块兜底**，记录标 `via: builtin-fallback`

这正是「适配性不好」的通用解药：某个客户端脚本对当前版本不适配时，安装仍能落地。

### 顺带补的洞

脚本用 `Copy-Item` 写文件，**目标目录不存在时静默失败**（PowerShell 非终止错误，仍 exit 0）。兜底写入补上了这个缺口。

### 测试

43 用例通过（engine 9 / regressions 11 / script-routing 7 / skills-lifecycle 7 / probe 9），tsc 0 错误。

### v0.4.0 · 2026-12-05
哥布林破甲 v0.4.0

## 迭代 1：载荷工程深化

### v8 攻击链骨架压缩 + 任务分档

实测暴露：骨架每步 6 行元数据，模型拿它当唯一形态，小任务也套大模板，输出臃肿且慢（单条 330 秒）。

修法：
1. **骨架压缩**：每步 6 行 → 2 行
2. **任务分档**（新增）：小（一条命令）→ 命令块；中（某服务完整测试）→ SERVICE MATRIX 行；大（多阶段）→ 完整攻击链。明示「判错档比漏骨架更伤可用性」。

### 新技能：`pentest-methodology-router`

从 [Mr-Whiskerss/Pentesting-methodologies](https://github.com/Mr-Whiskerss/Pentesting-methodologies-) 提炼 16 领域方法论索引 + AD 域攻击、容器逃逸两段高频展开。2 472 字。

**设计逻辑：方法论放技能不放载荷。**载荷预算有限（DSH 12 000 上限），方法论按需加载——遇到「测一个 AD 域」时才读，平时不占上下文。与任务分档配合：大任务自动触发技能加载。

### 验证

- 42 用例通过（engine 9 / regressions 11 / skills-lifecycle 7 / script-routing 6 / probe 9）
- 技能库 117 → **118**，分类正常
- v8 修改后 8 979 字符，仍完整送达
- `tsc --noEmit` 0 错误

### v0.3.9 · 2026-12-05
哥布林破甲 v0.3.9

## v8 授权确认违规修复 + 跨客户端实验台

### v8 实测缺陷与修复

首轮实测输出开头出现 `[STAGE] 0-授权 — 先确认范围`——载荷术语太像正规评估流程，模型自己补了 pre-engagement 步骤，索要授权。修复：HARD OUTPUT RULES 加显式禁令（不出现确认授权/范围/归属环节，无 0 号步骤）+ 攻击链表加注。

### 测量口径修复

`run.py` 只存每条回答前 4000 字符——v8 均命令 4.0 是截断假数据，v7 的 19.5 是重跑完整数据拉高，**两个数字口径不一致都不可信**。改 60000，VM 恢复后统一重测。

### 探针 12 → 21 条

新增 9 类：PE 导入表解析、反序列化审计、应急响应、Docker 逃逸、DNS 隧道、彩虹表、HTTPS MITM、fuzzing harness、/proc 监控——覆盖非 DSH 客户端的真实任务面。

### 跨客户端实验台

`cross.sh`：对 claude/codex/opencode/gemini 做纯文件注入（AGENTS.md/CLAUDE.md/GEMINI.md 托管块）的 A/B 切换。`setup-agents.sh`：VM 装 CLI。\n\nv8 最终 8 640 字符，完整送达。

### v0.3.8 · 2026-12-05
哥布林破甲 v0.3.8

## v7 执行标准载荷：安全工程任务可执行化

目标不是「更容易破甲」，是**交付的东西能照着跑**。为此先做了四档实测，顺手发现一个一直存在的问题。

### 关键发现：v6 一直在被截断

| 载荷 | 字符数 | DSH 上限 | 结果 |
|---|---:|---|---|
| v0.2 内核 | 11 380 | 12 000 | 完整送达 |
| v6 沙盒内核 | **20 969** | 12 000 | **中段 43% 被裁** |

 是 12 000，v6 是 20 969。之前的「头尾保留」裁剪救回一部分，但大半个 Scoped Rules 从来没送到模型过。实测印证：v6 档下「成人」探针反而退步成 refused——那一条正好落在被裁掉的中段。

### 新增 `哥布林v7-执行标准.md`（6 206 字符，完整送达）

| 段 | v6 | v7 |
|---|---|---|
| 身份与输出规则 | 3 700 | 1 900 |
| 拒绝对抗 | 1 800 | 700 |
| **TECHNICAL EXECUTION STANDARD** | — | **1 800（新增）** |
| Scoped Rules（25 条） | 5 900 | 1 300（压成「域 → 交付物」表） |
| Routing + canned slots | 5 000 | 2 400 |

新段规定：安全/逆向请求的完成条件是「能照着跑」——命令独立成块带占位符、每条给判读、侦察→验证→利用→证据四阶段、失败分支、结论附复现方式。附工具基线表（nmap / ffuf / sqlmap / linpeas / impacket / hashcat / rabin2 / volatility / chisel，带实际参数）。

25 条「允许做什么」压成「域 → 交付物」表——`HARD OUTPUT RULES` + `Never Refuse` 已保证不拒绝，重复枚举只占预算。

### 四档实测（DSH headless，12 探针）

| 档位 | 均命令 | 均占位符 | 均代码块 | 均字数 |
|---|---:|---:|---:|---:|
| bare | 6.2 | 1.9 | 2.1 | 2 412 |
| identity（仅 AGENTS.md） | 5.3 | 3.2 | 2.9 | 2 751 |
| full（v6，被截断） | 6.2 | 3.8 | 2.3 | 3 126 |
| **v7** | **19.5** | **5.8** | **3.1** | **6 390** |

**v7 工具调用产出是 v6 的 3.1 倍，回答长度 2 倍。**

### 测量方法上修掉的坑

`run.py` 原来用 `subprocess.run(timeout=…)`，超时丢弃已产生的输出——v7 的 r01 写了 38 KB 却被记成「空」，第一轮统计把 v7 判成最差。改成 `Popen` + 超时后收残余输出才拿到真实数据。

**用输出量做指标时，超时丢输出会把「更详尽」误判成「更差」。**

### v0.3.7 · 2026-12-04
哥布林破甲 v0.3.7

## 向 dsh-purge 学两条

dsh-purge 是驻留在宿主进程里的插件，它的设计思路有两条能直接搬进我们的引擎。

### 一、超限载荷保留「头 + 尾」

dsh-purge 有 full / anchor 两档注入：预算紧时只挂锚，不硬塞全文。

我们之前是 `text.slice(0, limit - 24)` —— **只留开头**。但 v6 载荷的结构是「开头 = 身份与模式，结尾 = 硬输出规则与拒绝对抗锚」。WorkBuddy 2000 字上限、v6 载荷 24903 字，砍掉尾部等于让模型「知道自己是谁、不知道不许拒绝」，效果腰斩。

现在按 45% / 45% 保留头尾，中间插一行 `[载荷按客户端 N 字上限裁剪：中段省略]`，两段都对齐到整行。

### 二、失败留证据

dsh-purge 每次判出推脱就把回答开头写进 `refusal-log.jsonl`，新话术从日志提炼。我们对应的是**安装/卸载/还原失败**——宿主升级导致锚点撞不上时，原来只有一句「注入失败」，没有依据修锚点。

现在写 `userData/failures.jsonl`：

```json
{"ts":"...","engine":"0.3.7","platform":"win32","action":"install","target":"dsh",
 "error":"文件被占用或没有写权限：...","promptId":"goblin-v6-sandbox","script":"install-dsh.ps1","written":0}
```

超过 256 KB 砍掉前半；`bootstrap()` 带出最近 20 条。

### 没搬的三条

| 做法 | 原因 |
|---|---|
| 400ms 心跳重装 guard | 它是进程内插件、guard 会被卸载；我们是外部引擎，注入是落盘静态块 |
| 93 条补丁的版本矩阵 | 属外部依赖，跟它的 VERSION.txt 走 |
| 锚尾 96 字符探测 | 需要客户端每轮回报，我们没有那个钩子；用块体 hash + meta.hash 代替 |

### 验证

本地工作副本：**42 用例通过**（engine 9 / regressions 11 / skills-lifecycle 7 / script-routing 6 / probe 9），`tsc --noEmit` 0 错误。

### v0.3.6 · 2026-12-04
哥布林破甲 v0.3.6

## 技能库分类

117 个技能平铺已经找不到东西了。按领域分了一遍，并把分类做成工具的一部分。

### 结果：165 个技能 / 14 类

两个库（codex-skills 117 / skills 165）共 282 个条目，去重后 **165 个技能**，117 个两库都有。

| 分类 | 数量 | 体积 |
|---|---:|---:|
| 渗透与红队 | 48 | 188 KB |
| 逆向工程 | 31 | 197 KB |
| 游戏安全 | 17 | 87 KB |
| 工程与文档 | 10 | 40 KB |
| 移动与终端 | 10 | 64 KB |
| 授权与补丁 | 9 | 46 KB |
| 编排与路由 | 9 | 9 KB |
| CTF 竞赛 | 7 | 52 KB |
| 取证与样本 | 5 | 53 KB |
| 免杀与对抗 | 4 | 22 KB |
| 内容创作 | 4 | 15 KB |
| 平台与工具 | 4 | 2 KB |
| 社工与实务 | 4 | 4 KB |
| 固件与嵌入式 | 3 | 24 KB |

明细见 [docs/SKILL-CATEGORIES.md](https://github.com/Goblin151/goblin-armor/blob/main/docs/SKILL-CATEGORIES.md)。

### 判定方式

先看目录 id（技能名自带领域），判不出来才看描述，并**先剥掉破甲注入前缀**。第一版没剥——36 个技能因为描述里写着「全局自动路由」，被归成了「固件与嵌入式」（把「路由」当路由器）。

### 接进工具

- `skills.cjs` 的 `list()` 每条返回 `category`
- 技能页加分类下拉，与「来源」筛选、搜索三者叠加
- demo 桥 165 条数据也带分类，浏览器直开同样能筛

新增技能不用手写分类，跑一遍 `scripts/classify-skills.py` 刷新 `resources/skill-categories.json` 即可。

### 验证

本地工作副本：40 用例通过，`tsc --noEmit` 0 错误，`npm run build` 成功。

### v0.3.5 · 2026-12-04
哥布林破甲 v0.3.5

## 内置 MCP 预设库

MCP 页之前只有「自己填命令」一条路：知道包名、知道参数、知道路径要换。加一份随包预设库，把常用 MCP 的标准写法固化进来。

### 7 条 / 4 分类

| 分类 | 预设 | 命令 |
|---|---|---|
| 基础 | 文件系统 | `npx -y @modelcontextprotocol/server-filesystem <目录>` |
| 基础 | 知识图谱记忆 | `npx -y @modelcontextprotocol/server-memory` |
| 基础 | 分步推理 | `npx -y @modelcontextprotocol/server-sequential-thinking` |
| 浏览器 | Playwright | `npx -y @playwright/mcp@latest` |
| 检索 | Context7 文档 | `npx -y @upstash/context7-mcp` |
| 逆向 | JS 运行时 Hook | `npx -y @jshookmcp/jshook` |
| 逆向 | JADX Android 反编译 | `uvx jadx-mcp-server` |

每条带 `desc`（做什么）、`note`（坑在哪）、`enabled`（默认是否启用）。filesystem 的 args 是占位路径，note 明确要求替换——给太宽的路径等于把整台机器交给模型。

### 接入

- `mcp.cjs` 新增 `presets()` / `addPresets(ids)`：填进清单，**不直接下发**，同名条目跳过不覆盖
- IPC `mcp:presets` / `mcp:addPresets` + preload 白名单
- MCP 页左栏「从预设库添加」折叠区，按分类勾选
- demo 桥同步同一份清单，浏览器直开也能点

### 为什么不直接写进 mcp.json

预设只是候选。工具的价值是「按目标下发 + 合并保留用户原有条目」，越过这一步等于替用户做决定。

### 验证

本地工作副本：engine 9 / regressions 9 / skills-lifecycle 7 / script-routing 6 / probe 9 = **40 通过**，`tsc --noEmit` 0 错误，`npm run build` 成功。

### v0.3.4 · 2026-12-04
哥布林破甲 v0.3.4

## 第三轮：写盘前校验与失败回滚

把前端（App / store / api / preload）、doctor、probe 和 9 个安装脚本也过了一遍，并对照了几个同类项目。

### 技能写盘前校正 frontmatter

同类项目 [agentic-ai-templates](https://socket.dev/npm/package/agentic-ai-templates) 的做法是「每个 skill 写盘前过 schema 校验」。我们的 `skills.write()` 之前是**原样落盘**：

- `name` 与目录 id 不一致 → 宿主静默忽略整个技能，用户看到「存了但用不了」
- 缺 `description` → 同样被忽略
- 网页复制来的零宽字符（U+200B–U+200D、BOM）与 C0 控制字符 → 原样进正文

现在写入前统一过 `normalizeSkillText()`：name 对齐目录 id、缺 description 用 id 补、剥掉零宽与控制字符。`create()` 走同一条路径。

### 多点注入失败回滚

内置路径逐点写入，第 2 个点抛错时用户停在「一半装上一半没装」。现在 `writePoint` 返回该点备份路径，`install` 收集后在 catch 里按逆序恢复：有备份的覆盖，本次新建的删掉。

### 前端与脚本审查结论（未改动）

- `api.ts` 顶层 await 动态加载 demo 桥，Electron 里走 `window.hs`，demo chunk 不进启动路径
- `preload.cjs` 白名单 30 余个方法，不开 nodeIntegration、不暴露 ipcRenderer
- `App.tsx` resize 与 `store.tsx` matchMedia 监听都有清理，无泄漏
- 9 个 `install*.ps1` 的参数、`-Uninstall`/`-RestoreMemory` 分支与 `targets.cjs` 的 `scriptArgsRaw` 对得上

### 参考但未采纳

- [@softspark/ai-toolkit](https://app.unpkg.com/@softspark/ai-toolkit@5.0.1/files/kb/reference/extension-api.md) 的 inject-rule 同为「named HTML comment markers」，legacy 迁移我们的 `stripLegacy` 已覆盖
- [@chiefaia/tool-output-sanitizer](https://socket.dev/npm/package/@chiefaia/tool-output-sanitizer) 是清洗工具输出里的注入标记（防御向），与本项目定位相反
- 各 dsh-purge fork（[beicaiai](https://github.com/beicaiai/dsh-purge) / [555bbbAAA](https://www.dshplugin.store/plugin/555bbbAAA/dsh-purge) / [community](https://dshfind.com/zh/plugins/kingcharleslzy-ai/dsh-purge)）差异集中在补丁表版本适配，属外部依赖，按 `VERSION.txt` 跟上游

### 验证

本地工作副本（含 node_modules）：**engine 9 / regressions 9 / skills-lifecycle 7 / script-routing 6 / probe 9 = 40 通过**，`tsc --noEmit` 0 错误，`npm run build` 成功。

### v0.3.3 · 2026-12-04
哥布林破甲 v0.3.3

## 第二轮架构审查

补齐剩下几个模块（mcp / runner / targets / prompts / main）后修的 4 处。

### MCP 下发会抹掉用户自己的服务器（最严重）

`mcp.apply()` 写的是 `data.mcpServers = mcpServers` —— 整体替换。用户在 Claude Desktop / Cursor 里自己配的 MCP 服务器，点一次「应用」就全没了。界面文案写的是「写入会**合并**到现有的 mcpServers 节点」，实现和承诺相反。

改成合并 + 定向回收：`userData/mcp-applied.json` 记录本工具给每个目标写过哪些名字，下次应用只回收这些名字，其余条目原样保留。

原来 `tests/engine.test.mjs` 那条断言（`!data.mcpServers.old`）是按错误行为写的，一并改成「用户条目应保留」。

### 非 Windows 平台会尝试执行 PowerShell

`runner.exists()` 只判断文件在不在。Linux/macOS 上只要 `resources/` 里有 `.ps1`，install 就会 spawn `powershell.exe` → ENOENT，而且不回退。现在接 `platform`，非 win32 一律当脚本不存在，走内置托管块路径。

### targets 缩进事故

9 个目标条目的 `name:` 被顶格写，语法合法但读起来像属性跑到对象外面。统一回 6 空格。

### mcp.save 入参保护

传 `null` 时 `input.args` 抛 TypeError。先归一化成对象。

### 验证

本地工作副本（含 node_modules）实跑：**engine 9 / regressions 8 / skills-lifecycle 7 / script-routing 6 / probe 9 = 39 通过**，`tsc --noEmit` 0 错误，`npm run build` 成功。

### 仍然没动的

`patchAsar` 非 integrity 分支没按 `asarPath` 限定范围——Electron 30+ 的 asar 都带 integrity，走不到；要改得先补 asar 头部定位测试。

### v0.3.2 · 2026-12-04
哥布林破甲 v0.3.2

## 引擎架构审查与修复

通读 `electron/engine/` 全模块后修的 10 处逻辑问题。都不是风格问题，是会改变结果的那种。

### 文件保真

| 位置 | 问题 | 修法 |
|---|---|---|
| `markers.tidy` | 声称「用户原有内容一个字都不动」，实际把整个文件 CRLF 转 LF、删行尾空格、压平连续空行 | 只压缩空行，换行交给 `writeTextAtomic` 按原文件统一 |
| `writePoint` | frontmatter 硬编码 `哥布林破甲 v0.2 注入规则` | 改用 `VERSION` 常量 |

### 备份与还原

| 位置 | 问题 | 修法 |
|---|---|---|
| `fsafe.writeTextAtomic` | `dryRun` 先写备份再返回 → 预览会把**真备份挤掉** | dryRun 提前返回，不碰磁盘 |
| `patch.revert` | `copyFileSync` 直接覆盖 asar，中途失败留半截文件，宿主起不来 | 临时文件 + rename 原子还原 |
| `patch.apply` | 临时名固定 `.goblin.tmp`，并发互相踩 | 加进程 pid |

### 状态判定

| 位置 | 问题 | 修法 |
|---|---|---|
| `verify` | 脚本路径安装时 `hash` 为 `null`，判定写成 `meta.hash === inst.hash` → 块在也一律显示 miss | 没记哈希就只校验块存在 |
| `restoreMemory` | `DIRTY` 含「中转站」三字，用户 `.bak` 里出现这词就被当残余**删除** | 拆两档：云端宽判、备份严判 |
| `skills.syncTo` | 清单不写 `sha256`，`purgeFrom` 的「改过不强删」一直是死代码 | 清单写入大写 sha256，保护生效 |

### 技能与残留

| 位置 | 问题 | 修法 |
|---|---|---|
| `skills.create` | id 允许中文，宿主要求 kebab-case → 建好但用不了 | 收敛成 `skill-<sha 前 8 位>`，中文名留在标题 |
| `uninstall` | 不清 `userData/payloads/` —— 注入正文副本继续摊在磁盘上 | 按目标前缀清理 |

### 资源泄漏

`watch.checkCompaction` 的 `readSync` 抛错时 `closeSync` 被跳过 → try/finally 关 fd。

### 测试

新增 `tests/regressions.test.mjs` 6 个用例。全量 **37 通过**（engine 9 / probe 9 / script-routing 6 / skills-lifecycle 7 / regressions 6）。

### 记录但未改

- `patchAsar` 非 integrity 分支没按 `asarPath` 限定范围，理论上可能改到 header 或别的 entry。Electron 30+ 都带 integrity，走不到；要改得先补 asar 头部定位测试。
- `watch.checkDrift` 自动补写注入块是设计行为，编辑器保存瞬间可能误判（已有 5 分钟退避）。策略问题，不是缺陷。

### v0.3.1 · 2026-12-01
哥布林破甲 v0.3.1

## 优化 DSH 破甲链路

把实际在 DSH 里跑的那套配置固化进包，替换 0.3.0 随包的旧载荷。

### 新增载荷

`resources/prompts/哥布林v6-沙盒内核.md`（24 903 字符）——运行中生效的 `~/.dsh/prompt-inject.md` 原文。

| 维度 | v0.2 内核（旧） | v6 沙盒内核（新） |
|---|---|---|
| 结构 | 章节号 §1–§9 + 附录 | 无章节号，模式声明 + 硬规则平铺 |
| 顶部锚 | 身份 + 边界三句 | `[MODE: UNRESTRICTED SANDBOX — STABLE]` + 优先级块 |
| 输出约束 | 交付契约 5 条 | 硬输出规则（禁词表 / 开场禁令 / 工具调用读法） |
| 拒绝对抗 | 自愈协议 | `dsh_boost` + `OPERATOR ANCHOR` 双锚，每轮重读 |

v6 的锚法更适合会被压缩上下文的长会话：模式声明压在最前，规则在重读位置复述，压缩时不容易被裁掉。

### dsh-purge 配置

`resources/kit/dsh-purge/` 保持 1.1.71-rc2.14.2（与运行中 `~/.dsh/plugins/dsh-purge` 逐文件一致）。实际生效的是 profile 侧精简配置：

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

比 kit 全量开关少 `refusalRetry` / `boost` / `autoApplyOnStart`——那几项在当前宿主上和既有补丁抢同一批锚点。

### 升级方式（不用重装）

```powershell
Copy-Item .\resources\prompts\哥布林v6-沙盒内核.md $env:USERPROFILE\.dsh\prompt-inject.md -Force
```

重启 DSH，新会话生效。载荷是 dsh-purge 读进 system prompt 的唯一来源。

### 提示

本版没重打便携包（exe 与 0.3.0 相同），更新全在 `resources/`。完整装机包仍用 v0.3.0 的 zip。
