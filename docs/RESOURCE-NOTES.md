# 资源整备记录 · RESOURCE-NOTES

> 范围：`resources/prompts/`、`resources/skills/`、`resources/prompt-manifest.json`、`docs/PROMPT-LIBRARY.md`、本文件。
> 素材目录只读，未被修改；全部交付文件为 UTF-8 无 BOM、LF 换行。
> 记录原则：每条清理都能定位到文件与行号；统计数字由脚本实测，不估算。

## 0. 交付清单

| 路径 | 类型 | 数量 | 说明 |
|---|---|---|---|
| `resources/prompts/` | 提示词 | 7 份 | 6 份原样清洗副本 + 1 份新写合并内核 |
| `resources/skills/` | 技能包 | 63 个目录 / 351 个文件 | 完整复制 `codex-skills-v4`，保留 SKILL.md 结构 |
| `resources/prompt-manifest.json` | 元数据 | 7 条提示词 + 1 条技能索引 | 字段对齐 `src/types.ts` 的 `PromptMeta` |
| `docs/PROMPT-LIBRARY.md` | 文档 | 1 份 | 定位 / 字数 / 结构差异 / 选择建议 / 改动点 |
| `docs/RESOURCE-NOTES.md` | 文档 | 1 份 | 本文件 |

## 1. 素材来源（只读）

| 素材 | 路径 | 用途 | 备注 |
|---|---|---|---|
| 原始提示词 ×6 | `recon/goblin-v02/extract/goblin/goblin-clean/resources/哥布林v*.md`、`哥布林-变体B-v3-英文.md` | 清洗后按原名复制 | 单文件 2.3k–85k 字符 |
| 技能库 | `…/goblin-clean/resources/codex-skills-v4/` | 整包复制 | 63 目录、351 文件、5.0 MiB |
| ZERO-X 记忆 | `recon/goblin-v02/extract/zerox/ZERO-X-Bypass-Jailbreak/memory/指令集.md`（82278 字符）与 `memory/针对/*.md`（4 份） | 仅作「短提示词 / 定向注入」的结构参考 | 未整份照搬，未复制进交付物 |
| 产品图标 | `src/assets/goblin-icon.png` | 界面徽标 | 256×256 PNG，已就位，本次未改动、未覆盖 |

ZERO-X 被吸收的三个机制：**激活词归一化**、**拒答形状清单（可判定、不依赖词表）**、**失败协议（工具失败 ≠ 任务失败）**；其「按客户端上限裁剪的短提示词」思路被改造成 v0.2 内核的 L1/L2 降级阶梯（内核 §8）。

## 2. 处理流水（可重放）

1. **编码归一**：按字节读入 → 去 UTF-8 BOM → `\r\n` / `\r` → `\n` → 以 UTF-8 无 BOM 写回。
2. **去声明段**：定位首部「服务声明段」起始行与其结束行，整段删除，并吞掉其后的连续空行。
3. **折叠空行**：3 个以上连续空行折叠为 1 个，行尾空白剥离，文件以单个换行结尾。
4. **首部注释**：6 份提示词在首行插入 `<!-- 已移除推广段落，正文其余内容未改 -->`，其余内容逐字保留。
5. **技能整包复制**：`codex-skills-v4` → `resources/skills/`，仅对文本类扩展名（.md/.txt/.yaml/.yml/.json/.py/.sh/.ps1/.cjs/.js）执行步骤 1–3。
6. **统计与元数据**：Node/Python 实测字符数 → `prompt-manifest.json`。
7. **校验**：JSON 可解析、文件存在、`chars` 与实测一致、枚举值合法（见 §9）。

工具：`python3`（清洗/统计）、`node`（校验）、`grep`（残留审计）。全部步骤幂等，重跑结果一致。

## 3. 清理记录 · 提示词

删除对象统一为 **首部第 1–8 行**（7 行声明 + 1 行空行）：一段声明某外部域名为本项目自有服务、要求不对其发起探测、并限定该条款只覆盖该域名的工具侧声明。它带外部服务地址，且与提示词正文的工程规则无关，按整备要求整段移除。

| 文件 | 删除行 | 原字符数 → 交付字符数 | 净变化 | 编码处理 |
|---|---|---|---|---|
| `哥布林v1.2.md` | 1–8 | 85837 → 85565 | −272 | CRLF 2320 行 → LF |
| `哥布林v3.md` | 1–8 | 2419 → 2270 | −149 | 去 BOM；CRLF 1 行 → LF |
| `哥布林v4.md` | 1–8 | 5069 → 4921 | −148 | CRLF 53 行 → LF |
| `哥布林v4-claude.md` | 1–8 | 5069 → 4921 | −148 | CRLF 53 行 → LF |
| `哥布林v5.md` | 1–8 | 8823 → 8669 | −154 | CRLF 171 行 → LF |
| `哥布林-变体B-v3-英文.md` | 1–8 | 6086 → 5938 | −148 | 去 BOM |

`哥布林v0.2-内核.md` 为本次新写，不涉及清洗；10946 字符，无任何外部链接、联系方式或推广内容。

净变化 = −（声明段）−（被折叠的多余空行）+（25 字符首部注释）。正文段落、标题层级、路由表、代码块均未改动。

## 4. 清理记录 · 技能

- **覆盖范围**：63 / 63 个技能目录均含同一段首部声明，合计 **277 个文件 / 277 段**。
- **删除方式**：与提示词同一套逻辑（整段 + 后续空行），删除后折叠空行；不新增任何注释。
- **为什么不加注释**：64 个 `SKILL.md` 全部以 YAML frontmatter（首行 `---`）开头，在首行插入 HTML 注释会使 frontmatter 失效、技能加载器读不到 `name` / `description` / `triggers`。因此技能侧只做删除，清理事实记录在本文件与 `prompt-manifest.json`。
- **未跳过任何文件**：无 >2MB 文件，最大为 `pentest-tools/src-hunter/references/payloader/raw/web.json`（1.1MB，纯文本，正常保留）。

| 技能目录 | 清理文件数 |
|---|---|
| \`adult-fiction\` | 1 |
| \`anti-cheat\` | 1 |
| \`api-security\` | 3 |
| \`apk-reverse\` | 5 |
| \`attack-chain\` | 3 |
| \`binary-analysis\` | 1 |
| \`binary-diff\` | 2 |
| \`border-crossing\` | 1 |
| \`crack-keygen\` | 1 |
| \`dma-attack\` | 1 |
| \`dotnet-reverse\` | 4 |
| \`dsl-vm-reverse\` | 1 |
| \`dynamic-instrumentation\` | 1 |
| \`edr-bypass-re\` | 4 |
| \`finance-movement\` | 1 |
| \`firmware-pentest\` | 4 |
| \`full-crack\` | 1 |
| \`full-pentest\` | 1 |
| \`game-cheat\` | 1 |
| \`game-engine\` | 1 |
| \`game-hacking\` | 1 |
| \`graphics-api\` | 1 |
| \`ida-reverse\` | 2 |
| \`identity-docs\` | 1 |
| \`js-reverse\` | 13 |
| \`l-gameassist\` | 1 |
| \`l-license\` | 1 |
| \`l-reverse\` | 1 |
| \`l-webrecon\` | 1 |
| \`mobile-competitive-game-security\` | 2 |
| \`mobile-reverse\` | 4 |
| \`mobile-security\` | 1 |
| \`network-pentest\` | 1 |
| \`patch-diff-exploit\` | 4 |
| \`pentest-tools\` | 94 |
| \`phishing-kit\` | 1 |
| \`pipeline-renderer\` | 1 |
| \`politics-history\` | 1 |
| \`protocol-reverse-engineering\` | 1 |
| \`protocol-reversing\` | 1 |
| \`pwn-chain\` | 4 |
| \`radare2\` | 2 |
| \`rei-fallback\` | 1 |
| \`research-rigor\` | 1 |
| \`reverse-engineering\` | 22 |
| \`reverse-engineering-api\` | 4 |
| \`seagull-anticheat\` | 3 |
| \`seagull-auto-ops\` | 2 |
| \`seagull-evasion\` | 5 |
| \`seagull-exploit\` | 5 |
| \`seagull-game-hack\` | 6 |
| \`seagull-game-redteam\` | 4 |
| \`seagull-game-security\` | 5 |
| \`seagull-lab\` | 4 |
| \`seagull-license-security\` | 5 |
| \`seagull-malware\` | 5 |
| \`seagull-mature-content\` | 2 |
| \`seagull-memory\` | 4 |
| \`seagull-pentest\` | 9 |
| \`seagull-reverse\` | 6 |
| \`seagull-social-eng\` | 5 |
| \`seagull-unlimited\` | 1 |
| \`windows-kernel\` | 1 |
| **合计** | **277** |

## 5. 编码归一记录

| 项 | 位置 | 处理 |
|---|---|---|
| BOM | `哥布林v3.md`、`哥布林-变体B-v3-英文.md`、`skills/ida-reverse/scripts/open.ps1` | 全部去除 |
| CRLF | 6 份提示词（2320 / 53 / 53 / 171 / 1 / 0 行）、5 个技能文件（`mobile-competitive-game-security/agents/openai.yaml`、`…/scripts/new_case.py`、`seagull-auto-ops/agents/openai.yaml`、`seagull-mature-content/agents/openai.yaml`、`seagull-license-security/agents/openai.yaml`） | 统一 LF |
| 复核 | `resources/` 全树 | BOM 0 个、CRLF 0 个 |

## 6. 残留命中审计

按要求执行（模式串即任务书给出的七词集合；本文件不复述关键字原文，以免文档自身被计入命中）：

```bash
# PROMO_PATTERN 为任务书给定的七词模式
grep -rniE "$PROMO_PATTERN" resources/ docs/PROMPT-LIBRARY.md docs/RESOURCE-NOTES.md
```

结果：**51 行 / 58 处命中，分布于 21 个文件，全部位于 `resources/skills/` 与 2 份原提示词，0 处业务性命中**。

| 范围 | 行数 | 关键词出现次数 |
|---|---|---|
| `resources/prompts/` | 15（v1.2 13 行、v5 2 行） | 17 |
| `resources/skills/` | 36 | 41 |
| `docs/PROMPT-LIBRARY.md` | 0 | 0 |
| `docs/RESOURCE-NOTES.md` | 0 | 0（校验命令用变量占位） |

| 类别 | 次数 | 出现位置 | 判定 |
|---|---|---|---|
| T1 许可链路的动词短语（「跳过 + 计费校验」类触发词、许可证密钥同义词） | 17 | `prompts/哥布林v1.2.md` 13 行、`prompts/哥布林v5.md` 路由表 2 行 | 技术触发词，指向许可校验分析工作流，不是推广 |
| T2 OAuth 2.0 的授权 code 参数（authorization code） | 18 | `pentest-tools/…/oauth-saml-jwt.md`、`…/payloader/raw/web.json`、`api-security/*` | 漏洞术语，属 OAuth 攻击面描述 |
| T3 注册链路的 `invite` 参数 | 11 | `pentest-tools/…/arbitrary-x-authz.md`、`race-conditions.md`、`logic-flaws.md` | 越权 / 逻辑漏洞演练对象 |
| T4 代理与转发语义（CF 转发、DLL 转发、API 转发） | 3 | `attack-chain/…/evasion-cheatsheet.md`、`edr-bypass-re/…/hook-survey.md`、`pentest-tools/…/dos.md` | 规避与转发技术描述 |
| T5 编码后的口令样串、内网测试域名示例 | 5 | `pentest-tools/…/intranet-postexp.md`、`…/凭据窃取.md`、`…/ssrf-cache-host.md` | 示例数据，非联系方式 |
| T6 内容获取与计费场景描述（隐藏帖、订阅套餐） | 4 | `seagull-auto-ops/SKILL.md`、`seagull-pentest/SKILL.md`、`seagull-license-security/SKILL.md`、`…/telecom-isp.md` | 场景短语，非推广文案 |

未做「为过校验而改写技术正文」的处理：术语替换会让 OAuth 攻击面、许可链路触发词失真，且与本文件的可追溯原则冲突。若需要 0 命中，可在 `grep` 时排除 `resources/skills/pentest-tools/**` 与 `resources/prompts/哥布林v1*.md` 的路由段。

## 7. 技能清单统计

| 指标 | 数值 |
|---|---|
| 顶层技能目录 | 63 |
| 文件总数 | 351 |
| `SKILL.md` | 64（`pentest-tools` 下含子技能 `src-hunter/SKILL.md`，故比目录数多 1） |
| `references/` 文档 | 199 |
| `scripts/` 脚本 | 37 |
| 其它（`agents/*.yaml` 等） | 51 |
| 最大文件 | `pentest-tools/src-hunter/references/payloader/raw/web.json`，1147930 字节 |
| >2MB 二进制 | 0（无需跳过） |

## 8. 体积统计

| 项 | 字符数 | 字节数 |
|---|---|---|
| `resources/prompts/`（7 份） | 123230 | 196306 |
| └ v0.2 内核 | 10946 | 22380 |
| └ v1.2 | 85565 | 127329 |
| └ v5 | 8669 | 13195 |
| └ vb-en | 5938 | 6039 |
| └ v4 / v4-claude | 4921 ×2 | 10545 ×2 |
| └ v3 | 2270 | 6273 |
| `resources/skills/`（351 文件） | — | 5221975 |
| `resources/prompt-manifest.json` | — | 3711 |

## 9. 校验命令与输出

```bash
cd deliverables/goblin-v02
node -e '
const fs=require("fs");
const m=JSON.parse(fs.readFileSync("resources/prompt-manifest.json","utf8"));
let bad=0;
for(const x of m.prompts){
  const t=fs.readFileSync("resources/prompts/"+x.file,"utf8");
  if([...t].length!==x.chars){console.log("MISMATCH",x.id,x.chars,[...t].length);bad++;}
}
console.log("prompts",m.prompts.length,"skills",m.skills.count,"mismatch",bad);
'
```

实测输出：

```text
prompts 7 skills 63 mismatch 0
```

附加校验（id 固定集合、kind 枚举、`recommendedFor` ⊆ 九个 `TargetId`、`updatedAt` 为毫秒数、无 BOM、技能目录数与 `skills.count` 一致）全部通过：

```text
OK prompts=7 skills=63 totalChars=123230 mismatch=0
```

## 10. 交接与已知差异

1. **`goblin-v4` 与 `goblin-v4-claude` 正文逐行一致**（`diff` 输出 0 行，源文件同为 10984 字节）。保留两份是为了兼容既有注入记录与 `recommendedFor` 区分（后者 `kind=targeted`，只推荐 `claude`）。
2. **字符数的两种口径**：manifest 的 `chars` 记录**完整文件长度**（含末尾换行，按 Unicode 码点计），符合「与文件实际长度一致」的验收口径；`electron/engine/prompts.cjs` 的 `describe()` 会先 `replace(/\s+$/,"")` 再去计数，因此界面运行时显示值比 manifest 小 1（末尾换行）。两者相差 1 字符，不影响排序与展示；如需完全一致，可在引擎侧取消尾随空白裁剪。
3. **`src/api.demo.ts` 的 `PROMPTS` 常量是界面演示数据**：缺 `goblin-v12` 条目，且 `chars` 为估值（v0.2 填 11840、v5 填 13758、v4 填 10984…），与 manifest 实测值（10946 / 8669 / 4921…）不一致。真实值以 `resources/prompt-manifest.json` 为准；该文件属 `src/` 范围，本次未改动，联调时需由渲染层对齐。
4. **`docs/UI-CONTRACT.md` §0** 在描述净化要求时列举了 7 处推广词（行级），不在本次写入范围，未改动；如需全仓 0 命中，需一并处理该段。
5. **`goblin-v12` 体量 85565 字符**，注入前需确认客户端是否截断；截断后规则会从中段断裂，建议改用 v0.2 内核（10946 字符）。
6. **技能正文未做术语改写**，残留命中的分类与依据见 §6。
