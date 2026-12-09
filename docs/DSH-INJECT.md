# DSH 破甲：直接文件注入

DSH 是唯一走「插件模式」的目标。这份文档记录它的**实际磁盘形态**，以及工具现在怎么把它装出来。

形态不是猜的，是照着一台真在跑破甲的 DSH（`dsh-purge 1.1.71-rc2.14.2`）逐个文件核对出来的。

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
│  │  │                              pnpm.onlyBuiltDependencies 含 "dsh-purge"（可选）
│  │  ├─ node_modules/dsh-purge/     ← 实体副本（pnpm install 的产物）
│  │  └─ cordis.patch.yml            - insert: [ {id: dsh-purge, inject:[systemPrompt,tools]} ]
│  └─ headless/
│     ├─ package.json                dependencies + bundles 同上
│     ├─ node_modules/dsh-purge  →  ~/.dsh/plugins/dsh-purge（符号链接）
│     └─ cordis.patch.yml            同上；另有一条 permission defaultPreset: danger-full-access
├─ prompt-inject.md                  ← 注入正文（插件读它当 system prompt）
├─ dsh-purge/
│  ├─ applied.json                   {"version":"1.1.71-rc2.14.2","sha":"apply:…"}
│  ├─ installed-rev                  apply:1.1.71-rc2.14.2
│  ├─ override-state.json
│  ├─ last-cwd.txt                   最近一次会话的工作目录（工作区 AGENTS.md 就按它找）
│  └─ refusal-log.jsonl
└─ managed-prompts/
   └─ prompt-inject.md.bak           装之前那份正文的备份
```

四件套缺任何一件，模型那边都不会有变化 —— 而安装脚本照样 `exit 0`。这就是 0.1.1 之前
「装完显示成功、实际没生效」的来源。

## 2. 现在的安装流程（引擎侧，`engine/dsh.cjs` 的 `createDshDeployer`）

| # | 动作 | 实现 |
|---|---|---|
| 1 | 复制插件 | 包内 `resources/kit/dsh-purge` → `~/.dsh/plugins/dsh-purge`；同版本（读 `package.json` 的 version）跳过，`force` 才覆盖 |
| 2 | 注册 profile | 调插件自带的 `bin/register.mjs --dsh-home <home>`：**一次遍历所有 profile**，`node_modules/dsh-purge` 用 junction（Windows）/ symlink 优先、失败回落整目录复制；`bundles`/`dependencies` 补条目；`cordis.patch.yml` 写 `insert`（带 `[]` 空 flow / flow-seq / unknown 三种形态保护）；顺带清 `dsh-purge-community` / `dsh-purge-panel` 残留 |
| 3 | 写注入正文 | 载荷 → `~/.dsh/prompt-inject.md`，旧文件先备份到 `managed-prompts/` |
| 4 | 技能 / AGENTS.md | 交给 `install-dsh.ps1 -NoPurge`：技能库同步、AGENTS.md、shield 载荷。加 `-NoPurge` 是因为插件已由第 1–2 步装好，两套同时跑会互相覆盖 |
| 5 | 宿主补丁 | `bin/dsh-purge.js --apply`：99 条补丁打进宿主文件 + asar 让位，写 `applied.json` |

跑 `node` 用的是 `process.execPath` + `ELECTRON_RUN_AS_NODE=1`（Electron 打包后没有独立 node），
所以两条用户机都能跑，不需要 PowerShell 之外的解释器。

## 3. 为什么不用原来那套 PowerShell

| 问题 | 说明 |
|---|---|
| 只装一个 profile | `install-dsh-purge.ps1` 的 `Resolve-ProfileDir` 取 desktop > web > 第一个带 `package.json` 的，**只注册一个**。多 profile（web + headless）时用另一个启动就是裸的 |
| 路径带空格会裂 | `Start-Process -ArgumentList` 是按空格拼字符串，payload 落在 `%APPDATA%\哥布林破甲\payloads\`，用户名带空格就被拆开（0.1.2 已手动加引号，但这类坑只增不减） |
| 调用链深 | 引擎 → `install-dsh.ps1` → `Start-Process powershell -File install-dsh-purge.ps1` → `Invoke-Node bin/register.mjs`，任何一层挂了只剩一个退出码 |
| 重复造轮子 | 注册逻辑插件自己就有（`bin/register.mjs`，作者为离线部署写的，带 legacy 清理和三种 YAML 形态保护），脚本里又实现了一遍 |

## 4. 验证

```bash
# 四件套就绪（引擎 API 与 UI 同源）
node -e 'const{createDshInspector}=require("./electron/engine/dsh.cjs");
console.log(createDshInspector({home:require("os").homedir(),env:process.env}).inspect())'

# 真机实测输出（本仓库开发机）
# ✔ 插件本体 — dsh-purge 1.1.71-rc2.14.2 · client.js 487 KB
# ✔ 注入正文 — 24.5 KB · 首行：<|im_start|>system:<project_instructions>
# ✔ profile 注册 — headless、web 已注册
# ✔ 宿主补丁 — 1.1.71-rc2.14.2 · apply:1.1.71-rc2.14.2
```

单元测试（不需要 PowerShell，也不需要真 DSH）：
`tests/dsh-readiness.test.mjs`（9 例）+ `tests/dsh-file-inject.test.mjs`（7 例）。

## 5. 版本基线

`resources/kit/dsh-purge` 与服务器在跑的插件逐字节一致（`diff -rq` 无差异，同版本同 76 个 js，
3.1 MB）。上游仓库 `devin667/dsh-purge-022` 目前 404（私有/已删），所以**服务器上这份就是唯一基线**；
换版本只能整目录替换 `resources/kit/dsh-purge`，再跑一遍上面第 4 节的验证。
