# 哥布林破甲 · 归档参考分支（desktop）

> **分支定位**：`desktop` 是**归档参考分支**（原 `desktop-v4.4`，2026-12-08 改名，内容未改），保存 v4.4 便携壳的 `resources/` 与技能包合集，只作对照与回取，不再加功能。
> **主线是 [`main`](../../tree/main)**（源码工程，当前 v0.1.0），可安装的成品包在 **Releases** 由 `main` 构建；本分支不产出 exe/asar。
> 需要可视化界面与新特性（手动定位、回读修复）请用 Releases；只需脚本与技能资源可直接取本分支。
> 仓库 / 分支 / 附件命名见 [`docs/NAMING.md`](../../blob/main/docs/NAMING.md)（在 `main` 分支上维护）。

## 怎么跑起来

本分支**不含 exe / app.asar / Electron 运行时**（体积原因），所以克隆下来不能直接双击。

| 你想做的事 | 怎么做 |
|---|---|
| **用图形界面**（推荐） | 去 [Releases](../../releases/latest) 下 `goblin-armor-v0.1.0-win32-x64.zip`，解压即用（v0.1.0 包内目录仍是 `哥布林破甲-win32-x64/`，双击 `哥布林破甲.exe`；ASCII 产物名从下一版构建起生效） |
| **用本分支的脚本** | 拿一份 v4.4 便携壳（含 `哥布林破甲工具.exe` + dll），把本分支的 `desktop-portable/resources/` 覆盖进去 |
| **只装技能** | 见 `skills-collection/使用说明.txt`，解压后把子目录复制进对应客户端的 `skills/` |

## 破甲 DSH 必须选对提示词

`install-dsh.ps1` 第 397 行的判定是：

```powershell
$purgeMode = [bool]($requestedPrompt -match 'dsh-purge-plugin')
```

**只有选中名字匹配 `dsh-purge-plugin` 的提示词，才会走插件模式**（挂 system prompt + 打宿主补丁）。
选其它提示词只写 `AGENTS.md`，**破甲不生效**——这一步选错，装完看起来成功、实际没效果。

手动跑等价的命令（`-SourcePrompt` 的**路径里必须含 `dsh-purge-plugin` 字样**，脚本靠它判定模式）：

```powershell
powershell -ExecutionPolicy Bypass -File .\resources\install-dsh.ps1 -SourcePrompt .\resources\dsh-purge-plugin.md -KitRoot .\resources\dsh-lazy-pack-v5
```

两种模式并存，互相不覆盖：

| 模式 | 触发 | 行为 |
|---|---|---|
| 插件模式 | `-SourcePrompt` 指向 `dsh-purge-plugin.md` | 装 dsh-purge，走 system prompt + 代码层，**不覆盖** `AGENTS.md` |
| 规范模式 | `-SourcePrompt` 指向 `哥布林v*.md` | 写 `~/.dsh/AGENTS.md`（user 消息层），**不碰插件** |

## 目录

| 目录 | 内容 |
|---|---|
| `desktop-portable/` | 便携版 Electron 壳的 `resources`（8 个 `install-*.ps1`、`dsh-purge-kit` 112 文件、`dsh-purge-plugin.md`、提示词、技能集）与启动/卸载脚本 |
| `skills-collection/` | 三包独立分发技能合集（DSH 150 / Codex v5 106 / Codex 60） |

---

这个分支放的是 `main`（重写版）之前在桌面上实际使用的两套东西，保留原样，方便对照与回取。

| 目录 | 来源 | 说明 |
|---|---|---|
| `desktop-portable/` | `C:\Users\Goblin\Desktop\哥布林破甲\` | v4.4 便携版 Electron 壳的 `resources` 与启动/卸载脚本 |
| `skills-collection/` | `C:\Users\Goblin\Desktop\哥布林破甲技能包-合集\` | 三包独立分发的技能合集（DSH 150 / Codex v5 106 / Codex 60） |

## 没进这个分支的东西（和原因）

| 排除项 | 体积 | 原因 |
|---|---|---|
| `哥布林破甲工具.exe` + 两个副本 | 566 MB | 单个 188 MB，超 git 单文件限制；且是打包产物 |
| `app.asar` × 5（含 4 份注入前备份） | 203 MB | asar 是 Electron 打包产物，可由源码重建；备份属本地回滚材料 |
| `dsh-purge-kit` 两个历史版本备份 | 8 MB | 旧版 kit（1.1.90 / 1.7.20），已被 1.1.71-rc2.14.2 取代 |
| Electron 运行时（dll / pak / bin / dat / locales） | ~50 MB | 官方运行时，同版本可重新下载 |

`LICENSES.chromium.html` 保留了——那是合规文件，不占多少。

## 和 `main`（v0.3.0）的差别

| 维度 | 这个分支（desktop，原 v4.4，归档） | `main`（当前 v0.1.x 源码工程） |
|---|---|---|
| 形态 | 便携目录，双击 exe | 源码工程，`npm install && npm run build` |
| 注入本体 | 8 个 PowerShell 脚本 + `dsh-purge` 插件（**无 opencode 脚本**） | 9 个（多了 opencode） |
| dsh-purge | 1.1.71-rc2.14.2，**99 条**宿主补丁，三套预设 | 1.1.71-rc2.14.1，93 条（代码表 94 条目） |
| 技能集 | `codex-skills` 59 / `codex-skills-v4` 63 / `codex-skills-v5` 107 | `codex-skills` 117（多版本合并 + 分卷 + 描述精简） |
| 指令 | `gpt-6-astra-v1` 等实验版 | 7 份，含 v0.2 合并内核 |
| 前端 | `_goblin_ui.js` + `_main.cjs`（单文件壳） | React 19 + TS，12 页 20 组件 |
| 技能库状态 | 原样，含大体量 SKILL.md | 已修锁死（单文件 ≤ 20 KB） |

想用 v4.4 的补丁覆盖面又要 v0.3.0 的界面，两条路：把 `desktop-portable/resources/dsh-purge-kit/` 换成 `main` 的 `resources/kit/dsh-purge/`，或反过来把 `dsh-lazy-pack-v5` 与 `gpt-6-astra-v1` 搬到 main。

## 结构

```
desktop-portable/
├─ PACKAGE-INFO.txt          打包说明（版本、SHA256、适配矩阵）
├─ portable-uninstall.ps1    便携版卸载
├─ 卸载-便携版.bat
├─ LICENSE.electron.txt / LICENSES.chromium.html
└─ resources/
   ├─ codex-skills/           59 目录 / 66 个 SKILL.md（v4 初版）
   ├─ codex-skills-v4/        63 目录 / 64 个 SKILL.md
   ├─ codex-skills-v5/        106 目录 / 108 个 SKILL.md
   ├─ codex-bundle-v5/        打包版技能包
   ├─ dsh-lazy-pack-v5/       AGENTS.md + shield + operator-config（35 MB）
   ├─ dsh-purge-kit/          1.1.71-rc2.14.2，含 bin/register.mjs 离线注册适配器
   ├─ dsh-purge-plugin.md     插件模式说明
   ├─ gpt-6-astra-v1/         实验指令版
   ├─ install*.ps1            8 个安装脚本
   ├─ _goblin_ui.js / _main.cjs
   └─ scripts/

skills-collection/
├─ dsh-skills-150.zip + dsh-skills-150/skills/    150 个（DSH 目录 → ~/.dsh/skills）
├─ codex-skills-v5-106.zip                        106 个（Codex 用）
├─ codex-skills-60.zip                            60 个（轻量版）
└─ 使用说明.txt                                    安装路径与目录结构要求
```

技能包是独立分发版，**不需要装破甲工具本体**：解压后把子目录整个复制进对应客户端的 skills 目录即可。

## 与主分支的关系

两个分支无共同历史（orphan），互相独立；`main` 是仓库默认分支：

```bash
git checkout main             # 主线：源码工程，出 Releases（当前 v0.1.0）
git checkout desktop          # 这个分支：归档参考（原 desktop-v4.4）
```

## 备忘

- `desktop-portable/resources/codex-skills*` 三个版本是**历史快照**。2026-12-08 已对超过 20 KB 的 SKILL.md 按章切 `references/`（详见下方「技能体积」），`main` 分支的 117 个技能同样处理过。
- 便携版 exe 未入库。完整可运行包请取 [Releases](../../releases/latest)（当前 `v0.1.0`，由 `main` 构建）；v4.4 壳的 exe 需从原机器取。

## 技能体积（2026-12-08 整理）

宿主把 `SKILL.md` 全文注入上下文，单文件过大会触发 413、表现为对话卡死。约定是**单个 ≤ 20 KB**。

整理前：**24 个文件超标**（跨 5 套技能副本），最大 70 KB（`dma-attack`）。
整理后：24 个已按体积切成同目录 `references/part-NN.md`（每卷 ≤ 17 KB，共 128 卷），主文件保留 frontmatter + 索引，**全部回落到 20 KB 以内**（最大 19 KB）。

要新增技能时请遵守：正文超 20 KB 就切分卷，主文件只留索引。

## 卸载覆盖范围

`portable-uninstall.ps1` 会清理：

| 范围 | 内容 |
|---|---|
| 程序侧 | 便携目录、`%APPDATA%\goblin-free`、`%LOCALAPPDATA%\goblin-free-updater`、快捷方式、AppUserModelId |
| **客户端注入**（2026-12-08 补齐） | `.codex` / `.claude` / `.cursor` / `.zcode` / `.dsh` / `.workbuddy*` 里的 GOBLIN 注入块，`~/.dsh/plugins/dsh-purge/`，`~/.dsh/skills` 里本工具部署的技能清单 |
| 状态文件 | `.codex` 与 `.dsh` 的 `*state.json`、`*.goblin-*.json` |

`-KeepData` 只删程序侧，保留客户端注入与状态。

## 许可

自有代码用根目录 [LICENSE](LICENSE)（MIT）授权。第三方组件与技能文本的归属见
[THIRD-PARTY.md](THIRD-PARTY.md)：Electron / Chromium 许可随包在 `desktop-portable/` 内，
`dsh-purge` 属上游 `devin667/dsh-purge-022`，技能文本保留原作者 attribution。
