# 哥布林破甲 · 项目来源与版本谱系

> 给协作方（另一台 DSH / 另一个 agent）的背景说明。
> 更新：2026-12-08

---

## 一句话

`Goblin151/goblin-armor` 这个仓库里混着**两个不同来源的东西**，用两个分支隔开。`D:\ubuntushare` 是第三个来源（交付物+实验台）。**不要当成同一个项目的三个副本。**

---

## 三个来源

### A. `desktop` 分支（原 `desktop-v4.4`） —— 老架构成品

| 项 | 值 |
|---|---|
| 本地 | `C:\Users\Goblin\Desktop\哥布林破甲`（908 MB） |
| GitHub | `desktop` 分支（原 `desktop-v4.4`）（6053 文件：`desktop-portable/` 4193 + `skills-collection/` 1858） |
| 形态 | **打包成品**：`哥布林破甲工具.exe`(188MB) + `resources/app.asar`(41MB) + 一堆 dll/pak |
| 破甲本体 | `resources/dsh-purge-kit/` = dsh-purge **1.1.71-rc2.14.2** |
| 注入方式 | PowerShell 脚本直接改 `app.asar`、写 `~/.dsh/plugins/dsh-purge`、打 99 条宿主补丁 |
| 关键文件 | `resources/dsh-purge-plugin.md`（模式开关） |
| 状态 | **能破甲**，已验证 |

### B. `D:\ubuntushare` —— v0.3 交付包 + 破甲实验台

| 项 | 值 |
|---|---|
| 本地 | `D:\ubuntushare`（703 MB） |
| 内容 | `5-goblin-v02-win32-x64.zip`(128MB，v0.3 便携版)<br>`6-goblin-v02-source.7z`(20MB，v0.3 源码)<br>`哥布林破甲-v0.3-完整交付/`、`破甲实验/` |
| `破甲实验/` | `inject.py` `run.py` `analyze.py` `deep-analyze.py` `probes.json` `payload.md` `ab.sh` `cross.sh` `summary.py` |
| 性质 | **交付物 + 实验台**，不是主线源码 |
| 状态 | 历史产物，保留作参考 |

> 交付清单里提到的 1~4 号包（`1-goblin-armor-original-full.7z` 等）在当前目录里**不存在**。

### C. `main` 分支 —— v0.5.0 新架构源码

| 项 | 值 |
|---|---|
| 本地 | `D:\cangku\DSH\deliverables\goblin-v02` |
| GitHub | `main` 分支（v0.5.0，2775 文件） |
| 形态 | **源码**：Electron 35 + Vite + React 19 + TypeScript |
| 结构 | `src/` UI（React）<br>`electron/engine/` 业务（13 个模块 3621 行）<br>`resources/` 资产（9 个 install-*.ps1 + kit + prompts + codex-skills 2317 文件） |
| 破甲本体 | `resources/kit/dsh-purge/`（与 A 完全相同的 3.1MB kit） |
| 状态 | UI 完整；破甲曾在 v0.5 重构时失效，**已于 2026-12-08 修复** |

---

## 版本演进

```
v4.4   纯 Electron + PowerShell 脚本注入      →  desktop 分支 / C盘桌面
  ↓ 重写
v0.3   Electron + Vite + React 初步改造       →  ubuntushare 的 5/6 号包
  ↓ 迭代
v0.5.0 当前版本，engine 模块化                →  main 分支 / goblin-v02
```

**v4.4 和 v0.5 不是同一份代码的新旧版本，是两套架构。** 把 v4.4 的 `app.asar` 逻辑直接搬进 v0.5 会冲掉 React 那套。

---

## 0.5 为什么不能破甲（已定位并修复）

### 根因

`resources/install-dsh.ps1` 第 397 行决定走哪条路：

```powershell
$purgeMode = [bool]($requestedPrompt -match 'dsh-purge-plugin')
```

**只有 `-SourcePrompt` 指向的文件名含 `dsh-purge-plugin`，才会进入插件模式，才会调用 `install-dsh-purge.ps1`。**

v0.5 重构时：

- `resources/prompts/` 里的 12 个提示词全是「哥布林vN」系列（规范模式，只写 `~/.dsh/AGENTS.md`）
- **`dsh-purge-plugin.md` 这个模式开关文件丢了**
- `prompt-manifest.json` 里也没有对应条目

结果：UI 里无论选哪个提示词，`$purgeMode` 恒为 `false` → dsh-purge 从不安装 → `~/.dsh/prompt-inject.md` 不存在 → 破甲不生效。

### 修复（2026-12-08）

```
commit 7d9b447  fix: 恢复 dsh-purge 插件模式入口
- 从 v4.4 恢复 resources/prompts/dsh-purge-plugin.md（991 字节）
- prompt-manifest.json 增加 kind=plugin 条目并置顶，recommendedFor=["dsh"]
```

### 验证方法

安装 DSH 时 UI 里必须选 **「dsh-purge 插件模式（破甲本体）」**，装完检查：

```bash
# 1. 插件目录存在
ls ~/.dsh/plugins/dsh-purge/

# 2. system prompt 注入文件存在且有内容
wc -c ~/.dsh/prompt-inject.md

# 3. profile 里挂了 dsh-purge
grep -A3 "dsh-purge" ~/.dsh/profiles/*/cordis.patch.yml
```

三条都在 = 破甲链路通。

---

## 迭代时注意

1. **两个分支别混**：`desktop-v4.4` 是老架构成品，`main` 是新架构源码。改 `main` 时不要参考 `desktop-portable/` 里的 asar 内部实现，那是打包后的产物。
2. **`resources/kit/dsh-purge` 是共享资产**：v4.4 和 v0.5 用的是同一个 3.1MB kit（dsh-purge 1.1.71-rc2.14.2），升级 kit 要两边一起换。
3. **破甲必须走插件模式**：任何「只写 AGENTS.md」的路径都不会破甲，因为 AGENTS.md 走 user 消息层，压不过 system prompt。
4. **`D:\ubuntushare\破甲实验\`** 里的 `inject.py` / `probes.json` / `payload.md` 是分析 DSH 宿主、构造探针的实验脚本，可以作为理解注入点的参考，但不是生产代码。
5. **两台电脑不同时在线**，代码走 git（服务器 bare 仓库 `/home/ubuntu/git/goblin-armor.git`），不要走同步盘传 git 仓库。

---

## 当前三处状态（2026-12-08 13:20）

| 位置 | 提交 | 说明 |
|---|---|---|
| 本地 `goblin-v02` | `7d9b447` | 含破甲修复 |
| 服务器 bare 仓库 | `7d9b447` | 已同步 |
| GitHub `main` | `4c60e0e` | 服务器 DSH 在 13:16 自动推的 82 文件更新，**不含** 7d9b447 的修复 |

> GitHub 与本地存在一个 commit 的分叉，等有代理时 `git pull github main` 合并。
