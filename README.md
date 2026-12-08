# 哥布林破甲 · 桌面主线（desktop）

> **分支定位**：`desktop` 是当前**桌面版主线**（原 `desktop-v4.4`，2026-12-08 改名，内容未改），内容是便携壳的 `resources/` 与技能包合集。
> 可安装的成品包在本仓库 **Releases**（`v0.0.x`，由 `main` 分支构建）；本分支不产出 exe/asar。
> 需要可视化界面与新特性（手动定位、回读修复）请用 Releases；只需脚本与技能资源请直接取本分支。

## 目录

| 目录 | 内容 |
|---|---|
| `desktop-portable/` | 便携版 Electron 壳的 `resources`（9 个 `install-*.ps1`、`dsh-purge-kit` 112 文件、`dsh-purge-plugin.md`、提示词、技能集）与启动/卸载脚本 |
| `skills-collection/` | 三包独立分发技能合集（DSH 150 / Codex v5 106 / Codex 60） |

---

这个分支放的是 `main`（v0.3.0 重写版）之前在桌面上实际使用的两套东西，保留原样，方便对照与回取。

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

| 维度 | 这个分支（desktop，原 v4.4） | `main`（v0.3.0 重写版） |
|---|---|---|
| 形态 | 便携目录，双击 exe | 源码工程，`npm install && npm run build` |
| 注入本体 | 8 个 PowerShell 脚本 + `dsh-purge` 插件 | 同上（9 个，多了 opencode） |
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
   ├─ codex-skills/           59 个（v4 初版，含 .system）
   ├─ codex-skills-v4/        63 个
   ├─ codex-skills-v5/        107 个
   ├─ codex-bundle-v5/        打包版技能包
   ├─ dsh-lazy-pack-v5/       AGENTS.md + shield + operator-config（32 MB）
   ├─ dsh-purge-kit/          1.1.71-rc2.14.2，含 bin/register.mjs 离线注册适配器
   ├─ dsh-purge-plugin.md     插件模式说明
   ├─ gpt-6-astra-v1/         实验指令版
   ├─ install*.ps1            9 个安装脚本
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

两个分支无共同历史（orphan），互相独立：

```bash
git checkout main            # v0.3.0 源码工程
git checkout desktop          # 这个分支（原 desktop-v4.4）
```

## 备忘

- `desktop-portable/resources/codex-skills*` 三个版本是**历史快照**，没有做过 `references/` 分卷，`dma-attack` 这类大文件仍在。真要用技能，优先取 `main` 的 `resources/codex-skills/`（117 个，已修锁死）。
- 便携版 exe 未入库。需要完整可运行包的话，在 `main` 的 Release 里取 v0.3.0 的 zip；v4.4 的 exe 只能从原机器取。
