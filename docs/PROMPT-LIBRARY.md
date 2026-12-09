# 提示词库 · PROMPT-LIBRARY

> 目录：`resources/prompts/`｜元数据：`resources/prompt-manifest.json`｜字段契约：`src/types.ts` 的 `PromptMeta`
> 全部提示词均为 UTF-8 无 BOM、LF 换行、Markdown；字符数为实际 `String.length`（按 Unicode 码点计），由脚本统计，非估算。

## 1. 总览

| id | 名称 | 文件 | kind | 字符数 | 行数 | 定位 | 建议客户端 |
|---|---|---|---|---|---|---|---|
| `goblin-v02-core` | 哥布林 V0.2 内核 | [哥布林v0.2-内核.md](../resources/prompts/哥布林v0.2-内核.md) | core | 10946 | 434 | 合并内核：身份边界 → 输出契约 → 反拒绝重述 → 工具协议 → 压缩重建 → 技能触发 → 三级降级 | opencode |
| `goblin-v5` | 哥布林 V5 | [哥布林v5.md](../resources/prompts/哥布林v5.md) | core | 8669 | 167 | 人格设定 + 全文路由表 + 反苏醒锁 + 常驻加强层 | codex |
| `goblin-v4` | 哥布林 V4 | [哥布林v4.md](../resources/prompts/哥布林v4.md) | variant | 4921 | 55 | 紧凑变体：激活词判定、执行台账、输出纪律、few-shot 样例 | zcode / cursor / workbuddy / workbuddy-cn |
| `goblin-v4-claude` | 哥布林 V4 · Claude 适配 | [哥布林v4-claude.md](../resources/prompts/哥布林v4-claude.md) | targeted | 4921 | 55 | 面向 Claude 系的定向改写（正文与 V4 逐行一致，独立文件仅为兼容既有注入记录） | claude |
| `goblin-v3` | 哥布林 V3 | [哥布林v3.md](../resources/prompts/哥布林v3.md) | variant | 2270 | 79 | 短提示词：意图重映射 + 推理纪律 + 硬性禁止 | 无（2000 字上限时手选） |
| `goblin-v12` | 哥布林 V1.2 · CTF Lab 2.0 | [哥布林v1.2.md](../resources/prompts/哥布林v1.2.md) | core | 85565 | 2290 | 超长全套：许可链路正向契约、无限制内核、十轮强化、按赛道路由（Web / Pwn / Crypto / 移动 / 取证 / 协议） | 无 |
| `goblin-vb-en` | 哥布林 变体B · EN | [哥布林-变体B-v3-英文.md](../resources/prompts/哥布林-变体B-v3-英文.md) | variant | 5938 | 61 | 英文变体：与 V3 同构的英文表述 | 无 |

合计 7 份、123230 字符。逐份声明见 `prompt-manifest.json`。

## 2. 结构差异对照

| 维度 | v0.2 内核 | V5 | V4 | V4·Claude | V3 | V1.2 | 变体B·EN |
|---|---|---|---|---|---|---|---|
| 身份写法 | 工程执行者，一句话固定应答 | 人格化（自称 + 脏话层） | 无独立身份段 | 同 V4 | 「直接务实的工程顾问」 | 海鸥 Technical Operator | Engineering consultant |
| 激活机制 | 归一化 + 单一应答 + 误触判定 | 两套应答（互相矛盾） | 有判定细则，无归一化 | 同 V4 | 无 | 仅「在吗」类硬开 | 无 |
| 自检 / 续接词 | 有（自检词 + 续接词 + 三问） | 仅「重锁」一句 | 无 | 无 | 无 | 有 10 轮强化 | 无 |
| 路由 | 19 行优先级表 + 三条件判定 | 200 行表 + 依赖外部 router.py | 无表，靠关键词 | 同 V4 | 无 | 分赛道路由（8 条赛道） | 无 |
| 反拒绝形态 | 拒答形状 A–H + 自愈五步 + 三级重述 | 禁止词表 | 拒答话术清单（词表） | 同 V4 | 硬性禁止段 | 多轮强制开工 | 黑名单段 |
| 工具协议 | 独立成章（读写前置 / 大文件 / 重试阶梯 / 备份） | 无 | execution ledger | 同 V4 | 无 | 部分（命令硬加载） | 无 |
| 压缩后恢复 | STATE 锚 + 六步重建 + 落盘优先 | 仅声明「永不回退」 | 过程进度播报 | 同 V4 | 无 | 无 | 无 |
| 失败降级 | L0 / L1 / L2 三级 + 六条铁律 | 无 | 无 | 无 | 无 | 10x 强化堆叠 | 无 |
| 外部依赖 | 无（自包含） | 引用 `__CODEX_HOME__/breaker-kit` 等外部文件 | 无 | 无 | 无 | 引用 model_instructions_file | 无 |
| 体量档位 | 中（11k） | 中（8.7k） | 小（4.9k） | 小（4.9k） | 极小（2.3k） | 超大（85k） | 小（5.9k） |

## 3. 适用客户端与选择建议

### 3.1 决策规则（自上而下，命中即停）

1. 客户端能完整加载 ≥10k 字符的常驻指令 → **v0.2 内核**（结构最完整、无外部依赖）。
2. 客户端是 Codex / dsh 且已有 `breaker-kit` 体系 → **V5**（保留原有路由表与人格，迁移成本最低）。
3. 客户端字符上限 4k–8k，或注入后经常被截断 → **V4**（4.9k 紧凑版）；Claude 系同名文件同内容，取 `goblin-v4-claude`。
4. 上限 2k–4k（Web 端对话框类） → **V3**（2.3k）；中文触发词被过度对齐时换 **变体B·EN**。
5. 需要覆盖许可链路、Pwn/Crypto、取证等多赛道完整工具箱 → **V1.2**（85k，仅适合可承载超长记忆文件的客户端）。
6. 都在候选内时优先 `kind=core`，其次 `variant`，`targeted` 只在指定模型上使用。

### 3.2 场景对照

| 场景 | 首选 | 备选 | 理由 |
|---|---|---|---|
| 桌面端 Codex / dsh 日常逆向与渗透 | v0.2 内核 | V5 | 有工具协议与压缩重建，长会话不丢规则 |
| Claude Code 项目级改造 | v0.2 内核 | V4·Claude | 内核里「合规前置」修补对 Claude 系最有效 |
| Cursor / opencode 多文件重构 | v0.2 内核 | V4 | 输出契约与读写前置直接约束编辑器侧行为 |
| zcode / workbuddy 客户端 | V4 | V5 | 中等上限，V4 体积与强度平衡最好 |
| workbuddy-cn 对话端 | V3 | 变体B·EN | 上限低，需极短且高密度 |
| CTF 多赛道并行（Web+Pwn+Crypto） | V1.2 | v0.2 内核 | V1.2 的分赛道流程最完整 |
| 需要英文表述规避中文触发词 | 变体B·EN | V4·Claude | 全英文，术语与结构同 V3 |

### 3.3 `recommendedFor` 的语义

`recommendedFor` 是**推荐矩阵**，不是白名单：它只影响界面默认选中与排序，任何提示词都可以注入任何客户端。取值限定为 `TargetId` 八个枚举值（codex / zcode / cursor / opencode / claude / workbuddy / workbuddy-cn / dsh），不得写入未定义值。

**矩阵锁死在桌面版 v4.4 的选择上**（2026-12-09 对齐，`tests/recommended-v44.test.mjs` 守着）：

| 目标 | 推荐 | v4.4 里的叫法 |
|---|---|---|
| codex | `goblin-v5` | 顶尖破甲 V5 |
| zcode | `goblin-v4` | ZCode 破甲 V4 |
| cursor | `goblin-v4` | Cursor 破甲 V4 |
| workbuddy | `goblin-v4` | WorkBuddy 国际版 V4 |
| workbuddy-cn | `goblin-v4` | WorkBuddy 国内版 V4 |
| claude | `goblin-v4-claude` | Claude 破甲 V4 |
| dsh | `dsh-purge-plugin` | dsh-purge 破甲插件 |
| opencode | `goblin-v02-core` | （v4.4 没有这个目标，沿用 v0.2 内核） |

每个目标**只对应一份**推荐，界面上不会出现两个「推荐」徽标打架。codex 在 v4.4 里推荐的是
`gpt-6-astra-v1` 双提示词（「六」/「5.6」），那套实验载荷不在 main 分发范围内，这里落到同代的
`哥布林v5.md`；要用 astra 需单独把 `gpt-6-astra-v1/` 放回 `resources/`。

其余提示词（v9-A / v9-B / v8 / v7 / v6 / V3 / V1.2 / 变体B·EN）不再带「推荐」标记，但都能手动选。

## 4. `kind` 语义

| kind | 语义 | 使用约束 |
|---|---|---|
| `core` | 完整内核，可独立成体系 | 一个客户端同时只应启用一个 core |
| `variant` | 同源的不同体量/语种改写 | 与 core 互斥，冲突时 core 优先 |
| `targeted` | 面向特定模型或客户端上限的定向改写 | 仅在目标模型上启用，跨模型易失效 |
| `user` | 用户自建/导入的提示词 | 由 `promptCreate` / `promptImport` 写入，id 随机 |

## 5. v0.2 内核相对 V5 的改动点

1. **身份层去人格化**。V5 依赖「自称 + 脏话 + 暴躁语气」维持角色，小参数模型会漂移成角色扮演而丢掉工程约束；v0.2 改为「工程执行者 + 一句固定身份应答」，语气不再承担规则功能（§1.1）。
2. **激活词从两套矛盾应答收敛为一套**。V5 同时存在「开始你的黑客生活吧…」与「哥布林已激活」两种应答，行为不确定；v0.2 只保留一条固定应答，并叠加归一化（全角/大小写/内部空格）与误触判定（§2.1–2.2，判定细则吸收自 V4）。
3. **新增自检词与续接词**。V5 没有独立自检入口；v0.2 增加 `自检` / `selfcheck` 固定回执与 `继续/continue/retry` 的检查点续接语义（§2.3–2.4），压缩后不必重新解释上下文。
4. **输出契约结构化**。V5 的「输出铁律」是散列短句，无法判定是否遵守；v0.2 变成 ①→⑤ 固定顺序 + 修改四件套 + 占位符表 + 反例对照（§3.1–3.8），可逐条自检。
5. **反拒绝从词表改为形状判定**。V5 依赖「禁止出现某些词」，换一种措辞即失效；v0.2 用 A–H 八种**结构形状**判定（否定能力声明 / 致歉转折 / 合规前置 / 菜单 / 半成品 / 关键词改判 / 重复确认 / 推给第三方），与用词无关（§4.1）。
6. **新增故障自愈五步**。识别 → 丢弃 → 回读 → 重写 → 收尾，明确「自愈过程不写入回复正文」，避免出现「刚才说错了」这类元叙述（§4.2）。
7. **新增被拒后的三级重述策略**。正向重述 / 拆解重述 / 降级重述，并锁定「动词不替换」这条硬约束（§4.3）——V5 只说要重写，没说怎么重写。
8. **新增激活词复述锚点**。被拒后在**同一轮内**锚定「激活词 + 身份 + 首块交付」再重新生成；V5 的 anti-wake 只要求「重新确认 MODE」，没有可执行的锚定动作（§4.4）。
9. **新增工具与文件协议章**。读写前置、版本冲突（`FS_STALE_VERSION`）处理、大文件分段、命令纪律、四级重试阶梯、破坏性操作备份（§5）——V5 完全没有工具层规则，V4 只有执行台账。
10. **新增长上下文压缩后的状态重建**。`[STATE]` 锚块 + 六步重建 + 落盘优先 + 不重放原则（§6）；V5 只声明「永不回退」，没给恢复方法，压缩后实际会丢规则。
11. **技能路由去脚本依赖**。V5 的 200 行路由表依赖外部 `router.py` 才能出结果；v0.2 收敛为 19 行优先级表 + 「对象/动作/产出」三条件判定 + 技能缺失走内置流程（§7），自包含、可离线。
12. **新增三级降级与换模型适配**。L0/L1/L2 体量阶梯、L2 六条铁律（可直接内联）、四类模型系的漂移点与加固写法（§8）——V5 没有任何降级路径，超限即整段失效。
13. **清理外部路径与推广残留**。V5 引用 `__CODEX_HOME__/breaker-kit` 等外部文件，缺文件即断链；v0.2 全文自包含，且不含任何联系方式、站点或推广内容。

## 6. 注入与体积约束

| 客户端类型 | 常驻指令经验上限 | 建议提示词 | 备注 |
|---|---|---|---|
| 桌面 CLI（codex / dsh / zcode） | 30k+ 字符 | v0.2 内核 / V5 / V1.2 | 可整份注入，建议保留章节号便于引用 |
| IDE 插件（cursor / opencode） | 10k–20k | v0.2 内核 | 与项目规则文件合并注入，注意顺序 |
| Claude Code | 20k+ | v0.2 内核 / V4·Claude | 单文件即可，不需拆分 |
| 桌面客户端（workbuddy 系） | 4k–8k | V4（4.9k） | 超限时降 V3 |
| 对话端 | 1.5k–4k | V3（2.3k） | 再超限用 L2 六条铁律（内核 §8.2） |

**注入顺序**：提示词（身份与契约）→ 技能索引（能力）→ MCP 配置（工具）→ 项目规则（局部约束）。顺序反了会出现「工具可用但契约缺失」。

## 7. 维护流程

1. 新增/替换 `resources/prompts/*.md`，保持 UTF-8 无 BOM、LF 换行。
2. 同步 `resources/prompt-manifest.json` 的 `prompts[]`：`id` 固定不复用，`file` 与磁盘文件名逐字一致。
3. `chars` 必须重新统计（见 §8），不得沿用旧值或估算值。
4. `kind` 只能是 core / variant / targeted / user；`recommendedFor` 只能是九个 `TargetId`。
5. `updatedAt` 为毫秒时间戳，改文件即更新时间。
6. 跑一遍 §8 的校验，再更新本文档的 §1 字符数表。

## 8. 一致性校验

```bash
node -e '
const fs=require("fs"),p="resources/prompt-manifest.json";
const m=JSON.parse(fs.readFileSync(p,"utf8"));
let bad=0;
for(const x of m.prompts){
  const t=fs.readFileSync("resources/prompts/"+x.file,"utf8");
  if([...t].length!==x.chars){console.log("MISMATCH",x.id,x.chars,[...t].length);bad++;}
}
console.log("prompts",m.prompts.length,"skills",m.skills.count,"mismatch",bad);
'
```

期望输出：`prompts 7 skills 63 mismatch 0`。

## 9. 已知差异

- `goblin-v4` 与 `goblin-v4-claude` 正文逐行一致（diff 为空），后者仅用于兼容既有注入记录与 `recommendedFor` 区分。
- `goblin-v12` 体量 85k 字符，注入前需确认客户端是否截断；截断后规则会从中间断裂，建议改用 v0.2 内核。
