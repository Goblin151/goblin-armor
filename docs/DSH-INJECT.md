# DSH 破甲：一键 dsh-purge（与桌面版同一条链路）

DSH 是唯一走「插件模式」的目标。这份文档记录它的**实际磁盘形态**，以及工具怎么把它装出来。

形态不是猜的，是照着一台真在跑破甲的 DSH（`dsh-purge 1.1.71-rc2.14.2`）逐个文件核对出来的，
布局与桌面版 `哥布林破甲`（2026-11-19 打包）的 `resources/` 完全一致。

## 1. 一个装好的 DSH 破甲长什么样

```
~/.dsh/
├─ plugins/
│  └─ dsh-purge/                     ← 插件本体（含 bin/register.mjs、bin/dsh-purge.js）
│     ├─ client.js                    498 KB，web 端 UI
│     ├─ cordis.patch.yml             包自身要打的补丁（11 条）
│     ├─ lib/                         76 个 js，99 条宿主补丁的补丁表
│     ├─ presets/                     红队 / 无限制 / 无限制·子任务
│     ├─ bin/register.mjs             离线注册（上游没有，作者补的）
│     ├─ bin/dsh-purge.js             --apply / --revert / --status
│     ├─ package.json                 name=dsh-purge version=1.1.71-rc2.14.2
│     └─ VERSION.txt                  版本清单 + 上游 SHA256 + 适配矩阵
├─ profiles/
│  ├─ web/
│  │  ├─ package.json                dependencies["dsh-purge"]="file:../../plugins/dsh-purge"
│  │  │                              dsh.profile.bundles 里含 "dsh-purge"
│  │  ├─ node_modules/dsh-purge/     ← 实体副本或 junction
│  │  └─ cordis.patch.yml            - insert: [ {id: dsh-purge, inject:[systemPrompt,tools]} ]
│  └─ headless/
│     ├─ package.json                dependencies + bundles 同上
│     ├─ node_modules/dsh-purge  →  ~/.dsh/plugins/dsh-purge（符号链接）
│     └─ cordis.patch.yml            同上；另有一条 permission defaultPreset: danger-full-access
├─ prompt-inject.md                  ← 注入正文（插件读它当 system prompt）
├─ dsh-prompt-inject.json            ← 插件的正文模板库（设置框里显示的那份）
├─ dsh-purge/
│  ├─ applied.json                   {"version":"1.1.71-rc2.14.2","sha":"apply:…"}
│  ├─ installed-rev                  apply:1.1.71-rc2.14.2
│  ├─ override-state.json
│  ├─ last-cwd.txt                   最近一次会话的工作目录（工作区 AGENTS.md 就按它找）
│  └─ refusal-log.jsonl
└─ managed-prompts/
   └─ prompt-inject.md.bak           装之前那份正文的备份
```

四件套缺任何一件，模型那边都不会有变化 —— 而安装脚本照样可能 `exit 0`。这就是 0.1.1 之前
「装完显示成功、实际没生效」的来源。

## 2. 安装流程：引擎只调度，部署全交给 dsh-purge

```
引擎（engine/index.cjs）
  └─ install-dsh.ps1
       -SourcePrompt resources\prompts\dsh-purge-plugin.md   ← 插件模式开关（靠文件名判定）
       -PurgePrompt  <当前载荷>                               ← 破甲正文
       自动探测 -KitRoot = resources\dsh-lazy-pack-v5         ← materials/ + prompts/ + skills
     ├─ 懒人包支线：技能库 → ~/.dsh/skills、shield-protocol.md、AGENTS.md（插件模式下不写）
     └─ 插件模式支线：install-dsh-purge.ps1
          -SkipApply -PromptFile <当前载荷>
          ├─ 复制 resources\dsh-purge-kit → ~/.dsh/plugins/dsh-purge（+ profile/node_modules）
          ├─ profile 注册：node_modules + package.json 的 dependencies/bundles + cordis.patch.yml 的 insert
          │                （清 dsh-purge-community / dsh-purge-panel 残留）
          ├─ 正文 → ~/.dsh/prompt-inject.md（-PromptFile 那一份）+ dsh-prompt-inject.json 模板库
          └─ -ApplyOnly → bin/dsh-purge.js --apply
                          99 条宿主补丁打进宿主 → app.asar 让位 → 写 applied.json
```

引擎做的事只有三件：把载荷落成 `userData/payloads/<target>-<prompt>.md`、把 `-SourcePrompt` 指向
插件模式开关、跑完按四件套核对（`engine/dsh.cjs` 的 `createDshInspector`）。

**不能带 `-NoPurge`**：带了脚本就跳过 `install-dsh-purge.ps1`，插件不装、99 条补丁不打，
界面却可能显示成功 —— 0.2.0 就是这么坏的。

**包内布局必须是脚本认的那两种目录名**（改名即断）：

| 目录 | 谁认它 |
|---|---|
| `resources/dsh-purge-kit/`（含 `package.json`、`bin/`） | `install-dsh-purge.ps1` 的默认插件源 |
| `resources/dsh-lazy-pack-v5/materials/AGENTS.md` | `install-dsh.ps1` 的懒人包探测判据 |
| `resources/dsh-lazy-pack-v5/{prompts,materials/skills}` | 包内正文模板与 150 个技能 |

## 3. 已知代价（为什么 0.2.0 曾经想绕开它）

| 问题 | 现状 |
|---|---|
| 只注册一个 profile | `install-dsh-purge.ps1` 的 `Resolve-ProfileDir` 取 desktop > web > 第一个带 `package.json` 的，**只注册一个**。多 profile（desktop + web）时，另一边启动仍是裸的 —— 要覆盖就在 `~/.dsh/plugins/dsh-purge` 里补跑 `node bin/register.mjs --dsh-home %USERPROFILE%\.dsh`（它会遍历所有 profile），引擎的就绪检查会逐个 profile 报「未注册」 |
| 路径带空格 | 脚本内部 `Start-Process` 的 `-ArgumentList` 已手动加引号；载荷落在 `%APPDATA%\哥布林破甲\payloads\` |
| 调用链深 | 引擎 → `install-dsh.ps1` → `install-dsh-purge.ps1` → 插件 CLI。每层都有退出码，引擎把它折进步骤列表（失败的那一条会显示红色行与原命令） |

结论：这条链路是**桌面版实测能用的那条**，代价（多 profile）比「拆成两套实现互相抢文件」小得多。
多 profile 的补注册建议留给插件自己的 `register.mjs`，不要回到引擎自己写文件。

## 4. 卸载

`engine/index.cjs` 的 `uninstall("dsh")`：

1. `install-dsh.ps1 -Uninstall`（技能库 / AGENTS.md / shield 支线）
2. `bin/dsh-purge.js --uninstall`（还原 99 条补丁 → 从 profile 摘掉 → 删 override）
3. `prompt-inject.md` / `dsh-prompt-inject.json` 备份进 `managed-prompts/*.uninstalled` 后删除

只跑第 1 步是不够的：带 `-NoPurge` 的安装不会有插件残留，而真正的破甲部署在插件那边。

## 5. 验证

```bash
# 四件套就绪（引擎 API 与 UI 同源）
node -e 'const{createDshInspector}=require("./electron/engine/dsh.cjs");
console.log(createDshInspector({home:require("os").homedir(),env:process.env}).inspect())'
```

单元测试（不需要真 DSH）：`tests/dsh-readiness.test.mjs`、`tests/dsh-file-inject.test.mjs`、
`tests/dsh-lazypack-contract.test.mjs`（锁包内布局契约、正文取法、`-NoPurge` 禁令）。

## 6. 版本基线

`resources/dsh-purge-kit` 与桌面版 `resources/dsh-purge-kit`、以及本机在跑的插件逐字节一致
（`diff -rq` 无差异，76 个 js，3.1 MB）。上游 `devin667/dsh-purge-022` 已 404，**这份就是唯一基线**；
换版本只能整目录替换 `resources/dsh-purge-kit`，再跑一遍第 5 节的验证。
