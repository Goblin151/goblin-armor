# 版本与发布规范

## 版本号

采用 **语义化版本 `MAJOR.MINOR.PATCH`**，Git tag 一律带 `v` 前缀：

```
v0.5.3        ← tag
0.5.3         ← package.json / app.getVersion()
```

两者必须一致，`scripts/pack.mjs` 用 `package.json` 的版本决定产物目录，`electron/main.cjs` 用 `app.getVersion()` 显示标题。

| 位 | 何时递增 | 例子 |
|---|---|---|
| **MAJOR** | 破坏性变更：目标注册表结构、配置文件格式、卸载不再干净 | 1.0.0 |
| **MINOR** | 新增客户端目标、新增提示词/技能库、新增界面模块 | 0.6.0 |
| **PATCH** | 修 bug、升依赖、改文案、改打包 | 0.5.3 |

**0.x 阶段保留但收紧**：`MINOR` 不保证向后兼容，`PATCH` 必须兼容。

## 发布门槛（缺一不发）

发版前必须全部通过，否则不建 release：

1. `npx tsc --noEmit` 零错误
2. `npm test`（`node --test tests/`）零失败；PowerShell 相关用例在非 Windows 环境允许 skip
3. `npx vite build` 成功
4. `npm run pack:win` 与 `npm run pack:linux` 均产出 zip
5. **包内容抽查**：`app.asar` 内代码与源码一致、`resources/prompts/*` 齐全
6. 依赖零高危：`osv-scanner` 或 osv.dev 查询目标运行时（Electron 等）**0 条已知公告**

## Release 规范

| 规则 | 说明 |
|---|---|
| **无二进制不发 release** | 只写说明的版本一律不建 release，改动记进 CHANGELOG |
| 附件命名 | `goblin-armor-v<版本>-<平台>-<架构>.zip`，全 ASCII，避免中文被截断 |
| 附件必须可下载验证 | 上传后取前 4 KB 比对本地头部；`state` 必须是 `uploaded` |
| Release 说明必含 | 根因/变更清单、版本对照、验证结果、SHA256、已知未做 |
| Latest 指向 | 永远指向最新一个带附件的稳定版 |
| 说明正文保留 | 任何删除的 release，说明先存档到 `docs/REMOVED-RELEASES.md` |

## 历史清理记录

2026-12-08：删除 v0.3.1 – v0.5.0 共 14 个**零附件** release 及其 tag，说明正文存档于
[`REMOVED-RELEASES.md`](REMOVED-RELEASES.md)。保留：

| tag | 资产 | 说明 |
|---|---|---|
| `v0.3.0` | 4 个（141.8 MB） | 首个带二进制的版本，保留作历史对照 |
| `v0.5.1` | 2 个（243.5 MB） | 回读修复 + 移除豆包，Electron 33.4.11 |
| `v0.5.3` | 2 个（300.8 MB） | Electron 44.9.1，当前 Latest |

## 升级依赖时的额外要求

升 Electron 这类运行时，必须在 release 说明里写明：

- 旧 → 新版本号，以及对应 Chromium / Node 版本
- 旧版本残留公告数 → 新版本公告数（注明查询源与时间）
- 最低系统要求是否变化（Electron 39+ 不再支持 Windows 7/8）
